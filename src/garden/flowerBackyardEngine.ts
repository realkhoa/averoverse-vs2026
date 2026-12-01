/**
 * @file src/garden/flowerBackyardEngine.ts
 * @brief Authoritative Flower Backyard & Apiary (Beekeeping) simulation engine integrated with
 *        perennial fruit orchards in Garden.tsx and Bistro dishes/decor in Restaurant.tsx.
 */

import type { GardenActionPayload } from '../../shared/types';
import { getFridgeUsedCount } from '../restaurant/restaurantEngine';

export type FlowerId = 'daisy' | 'sunflower' | 'rose' | 'jasmine' | 'lavender' | 'orchid';

export type ApiaryProductId = 'raw_honey' | 'fruit_honey' | 'beeswax' | 'royal_jelly';

export interface FlowerSpec {
  readonly id: FlowerId;
  readonly name: string;
  readonly emoji: string;
  readonly packetSize: number;
  readonly packetPriceVnd: number;
  readonly growCycles: number;
  readonly yieldBundles: number;
  readonly basePricePerBundleVnd: number;
  readonly nectarPerCycle: number;
  readonly bistroIngredientId?: string;
}

export interface FlowerPlot {
  readonly id: string;
  readonly index: number;
  readonly flowerId: FlowerId | null;
  readonly stage: number;
  readonly watered: boolean;
  readonly dryCycles: number;
  readonly dead: boolean;
}

export interface BeehiveSlot {
  readonly id: string;
  readonly index: number;
  readonly hasColony: boolean;
  readonly level: number;
  readonly rawHoneyStored: number;
  readonly fruitHoneyStored: number;
  readonly beeswaxStored: number;
  readonly royalJellyStored: number;
  readonly nectarConsumedTotal: number;
}

export interface FlowerBackyardState {
  readonly unlockedPlots: number;
  readonly plots: readonly FlowerPlot[];
  readonly hives: readonly BeehiveSlot[];
  readonly seedPackets: Readonly<Record<string, number>>;
  readonly flowerBundles: Readonly<Record<string, number>>;
  readonly apiaryProducts: Readonly<Record<string, number>>;
  readonly totalFlowersHarvested: number;
  readonly totalHoneyCollected: number;
}

export const INITIAL_FLOWER_PLOTS = 4;
export const MAX_FLOWER_PLOTS = 12;
export const FLOWER_PLOT_EXPAND_BASE_PRICE = 1_200_000;
export const MAX_BEEHIVES = 6;
export const BEEHIVE_BUILD_PRICE = 1_800_000;
export const BEE_COLONY_PRICE = 950_000;
export const BEEHIVE_UPGRADE_BASE_PRICE = 1_400_000;
export const BISTRO_DECOR_CYCLES_PER_BUNDLE = 15;

export const FLOWERS: Readonly<Record<FlowerId, FlowerSpec>> = {
  daisy: {
    id: 'daisy',
    name: 'Cúc Họa Mi',
    emoji: '🌼',
    packetSize: 4,
    packetPriceVnd: 45_000,
    growCycles: 3,
    yieldBundles: 5,
    basePricePerBundleVnd: 18_000,
    nectarPerCycle: 12,
  },
  sunflower: {
    id: 'sunflower',
    name: 'Hướng Dương',
    emoji: '🌻',
    packetSize: 4,
    packetPriceVnd: 80_000,
    growCycles: 4,
    yieldBundles: 5,
    basePricePerBundleVnd: 28_000,
    nectarPerCycle: 18,
  },
  rose: {
    id: 'rose',
    name: 'Hoa Hồng',
    emoji: '🌹',
    packetSize: 4,
    packetPriceVnd: 150_000,
    growCycles: 5,
    yieldBundles: 5,
    basePricePerBundleVnd: 48_000,
    nectarPerCycle: 24,
  },
  jasmine: {
    id: 'jasmine',
    name: 'Hoa Nhài',
    emoji: '🪷',
    packetSize: 4,
    packetPriceVnd: 220_000,
    growCycles: 6,
    yieldBundles: 6,
    basePricePerBundleVnd: 65_000,
    nectarPerCycle: 30,
    bistroIngredientId: 'jasmine_flower',
  },
  lavender: {
    id: 'lavender',
    name: 'Oải Hương',
    emoji: '🪻',
    packetSize: 4,
    packetPriceVnd: 320_000,
    growCycles: 7,
    yieldBundles: 6,
    basePricePerBundleVnd: 92_000,
    nectarPerCycle: 38,
  },
  orchid: {
    id: 'orchid',
    name: 'Phong Lan',
    emoji: '🌺',
    packetSize: 3,
    packetPriceVnd: 550_000,
    growCycles: 9,
    yieldBundles: 6,
    basePricePerBundleVnd: 165_000,
    nectarPerCycle: 50,
    bistroIngredientId: 'orchid_flower',
  },
};

export const APIARY_PRODUCT_META: Readonly<
  Record<ApiaryProductId, { readonly name: string; readonly unitPriceVnd: number; readonly unitLabel: string }>
> = {
  raw_honey: { name: 'Mật Ong Rừng', unitPriceVnd: 95_000, unitLabel: 'hũ' },
  fruit_honey: { name: 'Mật Ong Hoa Quả', unitPriceVnd: 145_000, unitLabel: 'hũ' },
  beeswax: { name: 'Sáp Ong', unitPriceVnd: 65_000, unitLabel: 'bánh' },
  royal_jelly: { name: 'Sữa Ong Chúa', unitPriceVnd: 320_000, unitLabel: 'lọ' },
};

/**
 * @brief Creates a fresh empty FlowerPlot.
 * @param index 1-based flower bed index.
 * @return Initialized FlowerPlot.
 */
export function createEmptyFlowerPlot(index: number): FlowerPlot {
  return {
    id: `fl-${index}`,
    index,
    flowerId: null,
    stage: 0,
    watered: false,
    dryCycles: 0,
    dead: false,
  };
}

/**
 * @brief Creates the initial FlowerBackyardState with 4 unlocked plots and starter daisy seeds.
 * @return Initialized FlowerBackyardState.
 */
export function createInitialFlowerBackyardState(): FlowerBackyardState {
  return {
    unlockedPlots: INITIAL_FLOWER_PLOTS,
    plots: Array.from({ length: INITIAL_FLOWER_PLOTS }, (_, i) => createEmptyFlowerPlot(i + 1)),
    hives: [],
    seedPackets: { daisy: 4 },
    flowerBundles: {},
    apiaryProducts: {},
    totalFlowersHarvested: 0,
    totalHoneyCollected: 0,
  };
}

/**
 * @brief Safely normalizes or initializes FlowerBackyardState from an existing GardenState record.
 * @param raw Optional persisted flowerBackyard property on GardenState.
 * @return Normalized FlowerBackyardState.
 */
export function normalizeFlowerBackyardState(raw?: FlowerBackyardState): FlowerBackyardState {
  if (!raw) return createInitialFlowerBackyardState();
  return {
    unlockedPlots: Math.max(INITIAL_FLOWER_PLOTS, Math.min(MAX_FLOWER_PLOTS, raw.unlockedPlots ?? INITIAL_FLOWER_PLOTS)),
    plots: Array.isArray(raw.plots) && raw.plots.length > 0 ? raw.plots : createInitialFlowerBackyardState().plots,
    hives: Array.isArray(raw.hives) ? raw.hives : [],
    seedPackets: raw.seedPackets ?? {},
    flowerBundles: raw.flowerBundles ?? {},
    apiaryProducts: raw.apiaryProducts ?? {},
    totalFlowersHarvested: raw.totalFlowersHarvested ?? 0,
    totalHoneyCollected: raw.totalHoneyCollected ?? 0,
  };
}

/**
 * @brief Computes cross-pollination buff granted by active Flower Backyard beehives to perennial fruit trees.
 * @param raw Optional persisted FlowerBackyardState.
 * @return Active colony count, fruit yield multiplier, and extra fruit cycle progression chance.
 */
export function getFlowerBackyardOrchardBuff(raw?: FlowerBackyardState): {
  readonly activeColonies: number;
  readonly totalHiveLevels: number;
  readonly yieldMultiplier: number;
  readonly extraFruitCycleChance: number;
} {
  const fb = normalizeFlowerBackyardState(raw);
  const activeHives = fb.hives.filter((h) => h.hasColony);
  const activeColonies = activeHives.length;
  const totalHiveLevels = activeHives.reduce((sum, h) => sum + h.level, 0);
  const yieldMultiplier = 1 + activeColonies * 0.06 + Math.max(0, totalHiveLevels - activeColonies) * 0.02;
  const extraFruitCycleChance = Math.min(0.6, activeColonies * 0.08);
  return {
    activeColonies,
    totalHiveLevels,
    yieldMultiplier: Math.round(yieldMultiplier * 100) / 100,
    extraFruitCycleChance,
  };
}

/**
 * @brief Computes total nectar aura available per cycle from growing/blooming flowers and perennial fruit trees.
 * @param fb Current FlowerBackyardState.
 * @param hasPerennialOrchard Whether the player has at least one perennial fruit tree planted.
 * @return Total nectar aura points.
 */
export function computeFlowerNectarAura(fb: FlowerBackyardState, hasPerennialOrchard: boolean): number {
  let aura = hasPerennialOrchard ? 40 : 0;
  for (const plot of fb.plots) {
    if (!plot.flowerId || plot.dead) continue;
    const spec = FLOWERS[plot.flowerId];
    if (!spec) continue;
    const bloomBonus = plot.stage >= spec.growCycles ? 1.5 : 0.7;
    aura += Math.round(spec.nectarPerCycle * bloomBonus);
  }
  return aura;
}

/**
 * @brief Advances all Flower Backyard plots and Apiary beehives by one authoritative server cycle.
 * @param raw Optional current FlowerBackyardState.
 * @param hasPerennialOrchard Whether the player owns planted perennial fruit trees (enables fruit honey).
 * @param isRainyWeather Whether current weather auto-waters outdoor flower beds.
 * @param rng Deterministic/PRNG source in `[0, 1)`.
 * @return Updated FlowerBackyardState and cycle summary log lines.
 */
export function advanceFlowerBackyardOneCycle(
  raw: FlowerBackyardState | undefined,
  hasPerennialOrchard: boolean,
  isRainyWeather: boolean,
  rng: () => number,
): { readonly state: FlowerBackyardState; readonly logs: string[] } {
  const prev = normalizeFlowerBackyardState(raw);
  const logs: string[] = [];

  const nextPlots = prev.plots.map((plot) => {
    if (!plot.flowerId || plot.dead) return plot;
    const spec = FLOWERS[plot.flowerId];
    if (!spec) return plot;
    const effectiveWatered = plot.watered || isRainyWeather;
    if (!effectiveWatered) {
      const nextDry = plot.dryCycles + 1;
      const dead = nextDry >= 3;
      if (dead) {
        logs.push(`[Flower Backyard] Luống #${plot.index} (${spec.name}) bị khô héo sau 3 cycle không tưới.`);
      }
      return { ...plot, watered: false, dryCycles: nextDry, dead };
    }
    const nextStage = Math.min(spec.growCycles, plot.stage + 1);
    return {
      ...plot,
      stage: nextStage,
      watered: false,
      dryCycles: 0,
    };
  });

  const nectarAura = computeFlowerNectarAura({ ...prev, plots: nextPlots }, hasPerennialOrchard);
  let honeyProduced = 0;

  const nextHives = prev.hives.map((hive) => {
    if (!hive.hasColony) return hive;
    const baseRate = 1 + (hive.level - 1) * 0.5;
    const auraFactor = Math.min(2.2, 0.5 + nectarAura / 100);
    const honeyGain = Math.max(1, Math.round(baseRate * auraFactor));
    const fruitGain = hasPerennialOrchard ? Math.max(1, Math.floor(honeyGain * 0.6)) : 0;
    const rawGain = hasPerennialOrchard ? Math.max(0, honeyGain - fruitGain) : honeyGain;
    const waxGain = rng() < 0.65 ? 1 : 0;
    const jellyGain = nectarAura >= 40 && rng() < 0.14 * hive.level ? 1 : 0;
    honeyProduced += rawGain + fruitGain;
    return {
      ...hive,
      rawHoneyStored: hive.rawHoneyStored + rawGain,
      fruitHoneyStored: hive.fruitHoneyStored + fruitGain,
      beeswaxStored: hive.beeswaxStored + waxGain,
      royalJellyStored: hive.royalJellyStored + jellyGain,
      nectarConsumedTotal: hive.nectarConsumedTotal + nectarAura,
    };
  });

  if (honeyProduced > 0) {
    logs.push(`[Apiary] Đàn ong tạo +${honeyProduced} hũ mật (Mật hoa: ${nectarAura}).`);
  }

  return {
    state: {
      ...prev,
      plots: nextPlots,
      hives: nextHives,
    },
    logs,
  };
}

/**
 * @brief Computes VND expansion price for the next flower plot slot.
 * @param currentUnlocked Currently unlocked flower plot count.
 * @return Price in VND.
 */
export function nextFlowerPlotPrice(currentUnlocked: number): number {
  const step = Math.max(0, currentUnlocked - INITIAL_FLOWER_PLOTS);
  return Math.round(FLOWER_PLOT_EXPAND_BASE_PRICE * Math.pow(1.45, step));
}

/**
 * @brief Computes VND upgrade cost for advancing a beehive from `level` to `level + 1`.
 * @param currentLevel Current beehive level (1 or 2).
 * @return Upgrade cost in VND.
 */
export function nextBeehiveUpgradePrice(currentLevel: number): number {
  return BEEHIVE_UPGRADE_BASE_PRICE * currentLevel;
}

/**
 * @brief Checks if a GardenActionPayload targets the Flower Backyard & Apiary subsystem.
 * @param action Discriminated GardenActionPayload.
 * @return True if handled by {@link applyFlowerBackyardAction}.
 */
export function isFlowerBackyardAction(action: GardenActionPayload): boolean {
  return action.type.startsWith('flower_');
}

/**
 * @brief Transfers eligible culinary flowers and honey products into Bistro fridge without exceeding fridgeCapacity.
 * @param currentFridge Current Bistro fridge inventory map.
 * @param flowerBundles Current Flower Backyard bundle inventory.
 * @param apiaryProducts Current Apiary product inventory.
 * @param fridgeCapacity Optional Bistro fridge capacity limit in kg.
 * @return Updated fridge, remaining flowerBundles, remaining apiaryProducts, moved count, and spaceLeft.
 */
function transferFlowerAndApiaryToBistroFridge(
  currentFridge: Readonly<Record<string, number>> | undefined,
  flowerBundles: Readonly<Partial<Record<FlowerId, number>>>,
  apiaryProducts: Readonly<Partial<Record<ApiaryProductId, number>>>,
  fridgeCapacity?: number,
): {
  fridge: Record<string, number>;
  nextBundles: Partial<Record<FlowerId, number>>;
  nextProducts: Partial<Record<ApiaryProductId, number>>;
  moved: number;
  spaceLeft: number;
  hasEligibleSupply: boolean;
} {
  const fridge: Record<string, number> = { ...(currentFridge ?? {}) };
  const nextBundles: Partial<Record<FlowerId, number>> = { ...flowerBundles };
  const nextProducts: Partial<Record<ApiaryProductId, number>> = { ...apiaryProducts };
  let spaceLeft =
    fridgeCapacity !== undefined && Number.isFinite(fridgeCapacity)
      ? Math.max(0, Math.floor(fridgeCapacity - getFridgeUsedCount(fridge)))
      : Number.POSITIVE_INFINITY;
  let moved = 0;
  let hasEligibleSupply = false;

  for (const spec of Object.values(FLOWERS)) {
    if (!spec.bistroIngredientId) continue;
    const qty = Math.max(0, Math.floor(nextBundles[spec.id] ?? 0));
    if (qty <= 0) continue;
    hasEligibleSupply = true;
    if (spaceLeft <= 0) continue;
    const take = Math.min(qty, spaceLeft);
    if (take <= 0) continue;
    fridge[spec.bistroIngredientId] = (fridge[spec.bistroIngredientId] ?? 0) + take;
    nextBundles[spec.id] = qty - take;
    spaceLeft = Number.isFinite(spaceLeft) ? spaceLeft - take : spaceLeft;
    moved += take;
  }

  for (const key of ['raw_honey', 'fruit_honey', 'royal_jelly'] as const) {
    const qty = Math.max(0, Math.floor(nextProducts[key] ?? 0));
    if (qty <= 0) continue;
    hasEligibleSupply = true;
    if (spaceLeft <= 0) continue;
    const take = Math.min(qty, spaceLeft);
    if (take <= 0) continue;
    fridge[key] = (fridge[key] ?? 0) + take;
    nextProducts[key] = qty - take;
    spaceLeft = Number.isFinite(spaceLeft) ? spaceLeft - take : spaceLeft;
    moved += take;
  }

  return { fridge, nextBundles, nextProducts, moved, spaceLeft, hasEligibleSupply };
}

/**
 * @brief Purely applies any `flower_*` GardenActionPayload to GardenState components.
 * @param input Snapshot containing balance, inventory, waterLevel, flowerBackyard, and restaurant decor/fridge.
 * @param action Discriminated `flower_*` action payload.
 * @return Outcome with updated fields, actionLog, and ok flag.
 */
export function applyFlowerBackyardAction(
  input: {
    readonly balanceVnd: number;
    readonly waterLevel: number;
    readonly flowerBackyard?: FlowerBackyardState;
    readonly bistroFridge?: Readonly<Record<string, number>>;
    readonly bistroFridgeCapacity?: number;
    readonly bistroDecor?: { readonly cyclesLeft: number; readonly flowerName: string | null };
  },
  action: GardenActionPayload,
): {
  readonly ok: boolean;
  readonly actionLog: string;
  readonly balanceVnd: number;
  readonly waterLevel: number;
  readonly flowerBackyard: FlowerBackyardState;
  readonly bistroFridge?: Record<string, number>;
  readonly bistroDecor?: { readonly cyclesLeft: number; readonly flowerName: string | null };
} {
  const fb = normalizeFlowerBackyardState(input.flowerBackyard);
  const fail = (msg: string) => ({
    ok: false,
    actionLog: msg,
    balanceVnd: input.balanceVnd,
    waterLevel: input.waterLevel,
    flowerBackyard: fb,
  });

  switch (action.type) {
    case 'flower_buy_seed': {
      const spec = FLOWERS[action.flowerId as FlowerId];
      if (!spec) return fail('Loài hoa không tồn tại.');
      const qty = Math.max(1, Math.min(20, Math.floor(action.qty ?? 1)));
      const cost = spec.packetPriceVnd * qty;
      if (input.balanceVnd < cost) return fail(`Cần ${cost.toLocaleString()}đ để mua gói hạt ${spec.name}.`);
      const seeds = spec.packetSize * qty;
      return {
        ok: true,
        actionLog: `Mua ${qty} gói hạt ${spec.name} (+${seeds} hạt, -${cost.toLocaleString()}đ).`,
        balanceVnd: input.balanceVnd - cost,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          seedPackets: { ...fb.seedPackets, [spec.id]: (fb.seedPackets[spec.id] ?? 0) + seeds },
        },
      };
    }

    case 'flower_plant': {
      const spec = FLOWERS[action.flowerId as FlowerId];
      if (!spec) return fail('Loài hoa không tồn tại.');
      const plot = fb.plots.find((p) => p.id === action.plotId);
      if (!plot) return fail('Luống hoa không hợp lệ.');
      if (plot.flowerId && !plot.dead) return fail('Luống hoa đang có cây, hãy thu hoạch hoặc dọn trước.');
      const owned = fb.seedPackets[spec.id] ?? 0;
      if (owned < 1) return fail(`Hết hạt giống ${spec.name}.`);
      return {
        ok: true,
        actionLog: `Gieo ${spec.name} vào luống #${plot.index}.`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          seedPackets: { ...fb.seedPackets, [spec.id]: owned - 1 },
          plots: fb.plots.map((p) =>
            p.id === plot.id
              ? { ...p, flowerId: spec.id, stage: 0, watered: false, dryCycles: 0, dead: false }
              : p,
          ),
        },
      };
    }

    case 'flower_water': {
      const plot = fb.plots.find((p) => p.id === action.plotId);
      if (!plot || !plot.flowerId || plot.dead) return fail('Luống hoa trống hoặc đã héo.');
      if (plot.watered) return fail('Luống hoa này đã được tưới ở cycle hiện tại.');
      if (input.waterLevel < 1) return fail('Hết nước tưới! Hãy bơm thêm nước ở Garden.');
      return {
        ok: true,
        actionLog: `Đã tưới nước luống hoa #${plot.index}.`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel - 1,
        flowerBackyard: {
          ...fb,
          plots: fb.plots.map((p) => (p.id === plot.id ? { ...p, watered: true, dryCycles: 0 } : p)),
        },
      };
    }

    case 'flower_water_all': {
      let water = input.waterLevel;
      let count = 0;
      const nextPlots = fb.plots.map((p) => {
        if (!p.flowerId || p.dead || p.watered || water < 1) return p;
        water -= 1;
        count += 1;
        return { ...p, watered: true, dryCycles: 0 };
      });
      if (count === 0) return fail('Không có luống hoa nào cần tưới (hoặc thiếu nước).');
      return {
        ok: true,
        actionLog: `Đã tưới ${count} luống hoa.`,
        balanceVnd: input.balanceVnd,
        waterLevel: water,
        flowerBackyard: { ...fb, plots: nextPlots },
      };
    }

    case 'flower_harvest': {
      const plot = fb.plots.find((p) => p.id === action.plotId);
      if (!plot || !plot.flowerId) return fail('Luống hoa đang trống.');
      if (plot.dead) {
        return {
          ok: true,
          actionLog: `Đã dọn luống hoa héo #${plot.index}.`,
          balanceVnd: input.balanceVnd,
          waterLevel: input.waterLevel,
          flowerBackyard: {
            ...fb,
            plots: fb.plots.map((p) => (p.id === plot.id ? createEmptyFlowerPlot(p.index) : p)),
          },
        };
      }
      const spec = FLOWERS[plot.flowerId];
      if (!spec || plot.stage < spec.growCycles) {
        return fail('Hoa chưa nở rộ để thu hoạch.');
      }
      return {
        ok: true,
        actionLog: `Thu hoạch +${spec.yieldBundles} bó ${spec.name}!`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          plots: fb.plots.map((p) => (p.id === plot.id ? createEmptyFlowerPlot(p.index) : p)),
          flowerBundles: {
            ...fb.flowerBundles,
            [spec.id]: (fb.flowerBundles[spec.id] ?? 0) + spec.yieldBundles,
          },
          totalFlowersHarvested: fb.totalFlowersHarvested + spec.yieldBundles,
        },
      };
    }

    case 'flower_harvest_all': {
      let count = 0;
      const bundles = { ...fb.flowerBundles };
      let harvested = 0;
      const nextPlots = fb.plots.map((p) => {
        if (!p.flowerId || p.dead) return p;
        const spec = FLOWERS[p.flowerId];
        if (!spec || p.stage < spec.growCycles) return p;
        bundles[spec.id] = (bundles[spec.id] ?? 0) + spec.yieldBundles;
        harvested += spec.yieldBundles;
        count += 1;
        return createEmptyFlowerPlot(p.index);
      });
      if (count === 0) return fail('Chưa có luống hoa nào nở để thu hoạch.');
      return {
        ok: true,
        actionLog: `Thu hoạch ${count} luống hoa (+${harvested} bó).`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          plots: nextPlots,
          flowerBundles: bundles,
          totalFlowersHarvested: fb.totalFlowersHarvested + harvested,
        },
      };
    }

    case 'flower_expand_plot': {
      if (fb.unlockedPlots >= MAX_FLOWER_PLOTS) return fail('Sân sau đã mở tối đa 12 luống hoa.');
      const price = nextFlowerPlotPrice(fb.unlockedPlots);
      if (input.balanceVnd < price) return fail(`Cần ${price.toLocaleString()}đ để mở thêm luống hoa.`);
      const nextIndex = fb.unlockedPlots + 1;
      return {
        ok: true,
        actionLog: `Mở rộng luống hoa #${nextIndex} (-${price.toLocaleString()}đ).`,
        balanceVnd: input.balanceVnd - price,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          unlockedPlots: nextIndex,
          plots: [...fb.plots, createEmptyFlowerPlot(nextIndex)],
        },
      };
    }

    case 'flower_build_hive': {
      if (fb.hives.length >= MAX_BEEHIVES) return fail(`Đã đạt tối đa ${MAX_BEEHIVES} thùng ong.`);
      if (input.balanceVnd < BEEHIVE_BUILD_PRICE) {
        return fail(`Cần ${BEEHIVE_BUILD_PRICE.toLocaleString()}đ để đóng thùng ong mới.`);
      }
      const nextIdx = fb.hives.length + 1;
      const newHive: BeehiveSlot = {
        id: `hive-${nextIdx}`,
        index: nextIdx,
        hasColony: false,
        level: 1,
        rawHoneyStored: 0,
        fruitHoneyStored: 0,
        beeswaxStored: 0,
        royalJellyStored: 0,
        nectarConsumedTotal: 0,
      };
      return {
        ok: true,
        actionLog: `Đã dựng Thùng Ong #${nextIdx} (-${BEEHIVE_BUILD_PRICE.toLocaleString()}đ).`,
        balanceVnd: input.balanceVnd - BEEHIVE_BUILD_PRICE,
        waterLevel: input.waterLevel,
        flowerBackyard: { ...fb, hives: [...fb.hives, newHive] },
      };
    }

    case 'flower_stock_bees': {
      const hive = fb.hives.find((h) => h.id === action.hiveId);
      if (!hive) return fail('Không tìm thấy thùng ong.');
      if (hive.hasColony) return fail('Thùng ong này đã có đàn ong.');
      if (input.balanceVnd < BEE_COLONY_PRICE) {
        return fail(`Cần ${BEE_COLONY_PRICE.toLocaleString()}đ để mua Ong Chúa & đàn ong.`);
      }
      return {
        ok: true,
        actionLog: `Thả đàn ong vào Thùng #${hive.index} (đã kích hoạt buff Thụ phấn Vườn cây ăn quả!).`,
        balanceVnd: input.balanceVnd - BEE_COLONY_PRICE,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          hives: fb.hives.map((h) => (h.id === hive.id ? { ...h, hasColony: true } : h)),
        },
      };
    }

    case 'flower_upgrade_hive': {
      const hive = fb.hives.find((h) => h.id === action.hiveId);
      if (!hive || !hive.hasColony) return fail('Cần có đàn ong trong thùng trước khi nâng cấp.');
      if (hive.level >= 3) return fail('Thùng ong đã đạt cấp tối đa (Lv.3).');
      const cost = nextBeehiveUpgradePrice(hive.level);
      if (input.balanceVnd < cost) return fail(`Cần ${cost.toLocaleString()}đ để nâng cấp thùng ong.`);
      return {
        ok: true,
        actionLog: `Nâng cấp Thùng Ong #${hive.index} lên Lv.${hive.level + 1}.`,
        balanceVnd: input.balanceVnd - cost,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          hives: fb.hives.map((h) => (h.id === hive.id ? { ...h, level: h.level + 1 } : h)),
        },
      };
    }

    case 'flower_collect_hive': {
      const hive = fb.hives.find((h) => h.id === action.hiveId);
      if (!hive) return fail('Không tìm thấy thùng ong.');
      const total = hive.rawHoneyStored + hive.fruitHoneyStored + hive.beeswaxStored + hive.royalJellyStored;
      if (total < 1) return fail('Thùng ong chưa có sản phẩm để thu.');
      const nextProducts = {
        ...fb.apiaryProducts,
        raw_honey: (fb.apiaryProducts.raw_honey ?? 0) + hive.rawHoneyStored,
        fruit_honey: (fb.apiaryProducts.fruit_honey ?? 0) + hive.fruitHoneyStored,
        beeswax: (fb.apiaryProducts.beeswax ?? 0) + hive.beeswaxStored,
        royal_jelly: (fb.apiaryProducts.royal_jelly ?? 0) + hive.royalJellyStored,
      };
      return {
        ok: true,
        actionLog: `Thu Thùng Ong #${hive.index}: +${hive.rawHoneyStored} Mật rừng, +${hive.fruitHoneyStored} Mật hoa quả, +${hive.beeswaxStored} Sáp, +${hive.royalJellyStored} Sữa ong chúa.`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          apiaryProducts: nextProducts,
          totalHoneyCollected: fb.totalHoneyCollected + hive.rawHoneyStored + hive.fruitHoneyStored,
          hives: fb.hives.map((h) =>
            h.id === hive.id
              ? { ...h, rawHoneyStored: 0, fruitHoneyStored: 0, beeswaxStored: 0, royalJellyStored: 0 }
              : h,
          ),
        },
      };
    }

    case 'flower_collect_all_hives': {
      let rawSum = 0;
      let fruitSum = 0;
      let waxSum = 0;
      let jellySum = 0;
      const nextHives = fb.hives.map((h) => {
        rawSum += h.rawHoneyStored;
        fruitSum += h.fruitHoneyStored;
        waxSum += h.beeswaxStored;
        jellySum += h.royalJellyStored;
        return { ...h, rawHoneyStored: 0, fruitHoneyStored: 0, beeswaxStored: 0, royalJellyStored: 0 };
      });
      if (rawSum + fruitSum + waxSum + jellySum < 1) return fail('Các thùng ong đều chưa có mật để thu.');
      return {
        ok: true,
        actionLog: `Thu toàn bộ trại ong: +${rawSum} Mật rừng, +${fruitSum} Mật hoa quả, +${waxSum} Sáp, +${jellySum} Sữa ong chúa.`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          hives: nextHives,
          totalHoneyCollected: fb.totalHoneyCollected + rawSum + fruitSum,
          apiaryProducts: {
            ...fb.apiaryProducts,
            raw_honey: (fb.apiaryProducts.raw_honey ?? 0) + rawSum,
            fruit_honey: (fb.apiaryProducts.fruit_honey ?? 0) + fruitSum,
            beeswax: (fb.apiaryProducts.beeswax ?? 0) + waxSum,
            royal_jelly: (fb.apiaryProducts.royal_jelly ?? 0) + jellySum,
          },
        },
      };
    }

    case 'flower_sell_all': {
      let earned = 0;
      for (const [fId, qty] of Object.entries(fb.flowerBundles)) {
        const spec = FLOWERS[fId as FlowerId];
        if (spec && qty > 0) earned += spec.basePricePerBundleVnd * qty;
      }
      for (const [pId, qty] of Object.entries(fb.apiaryProducts)) {
        const meta = APIARY_PRODUCT_META[pId as ApiaryProductId];
        if (meta && qty > 0) earned += meta.unitPriceVnd * qty;
      }
      if (earned <= 0) return fail('Kho Flower Backyard đang trống.');
      return {
        ok: true,
        actionLog: `Bán toàn bộ hoa & mật ong tại Flower Backyard (+${earned.toLocaleString()}đ).`,
        balanceVnd: input.balanceVnd + earned,
        waterLevel: input.waterLevel,
        flowerBackyard: { ...fb, flowerBundles: {}, apiaryProducts: {} },
      };
    }

    case 'flower_send_decor_bistro': {
      const fId = action.flowerId as FlowerId;
      const spec = FLOWERS[fId];
      if (!spec) return fail('Loài hoa không hợp lệ.');
      const owned = fb.flowerBundles[fId] ?? 0;
      if (owned < 1) return fail(`Không có bó ${spec.name} trong kho để cắm bàn Bistro.`);
      const prevCycles = input.bistroDecor?.cyclesLeft ?? 0;
      return {
        ok: true,
        actionLog: `Đã gửi 1 bó ${spec.name} cắm Bình Hoa Tươi Bistro (+${BISTRO_DECOR_CYCLES_PER_BUNDLE} cycle giảm tụt kiên nhẫn & +15% Tip)!`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          flowerBundles: { ...fb.flowerBundles, [fId]: owned - 1 },
        },
        bistroDecor: {
          cyclesLeft: prevCycles + BISTRO_DECOR_CYCLES_PER_BUNDLE,
          flowerName: spec.name,
        },
      };
    }

    case 'flower_transfer_to_bistro': {
      const transfer = transferFlowerAndApiaryToBistroFridge(
        input.bistroFridge,
        fb.flowerBundles,
        fb.apiaryProducts,
        input.bistroFridgeCapacity,
      );

      if (transfer.moved === 0) {
        return fail(
          transfer.hasEligibleSupply
            ? 'Tủ lạnh Bistro đã đầy! Hãy nâng cấp sức chứa tủ lạnh hoặc bán bớt trước khi chuyển.'
            : 'Chưa có Hoa Nhài / Phong Lan / Mật ong / Sữa ong chúa để chuyển sang Bistro.',
        );
      }
      return {
        ok: true,
        actionLog: `Đã chuyển ${transfer.moved} nguyên liệu hoa & mật sang Tủ lạnh Bistro!`,
        balanceVnd: input.balanceVnd,
        waterLevel: input.waterLevel,
        flowerBackyard: {
          ...fb,
          flowerBundles: transfer.nextBundles,
          apiaryProducts: transfer.nextProducts,
        },
        bistroFridge: transfer.fridge,
      };
    }

    default:
      return fail('Thao tác Flower Backyard không hợp lệ.');
  }
}

/**
 * @brief Executes automated Flower Backyard & Apiary care on behalf of the hired Farm Worker.
 * @param input Current state slices (flowerBackyard, balance, water, worker task flags, bistro).
 * @return Updated state slices and concise summary parts for worker logs.
 */
export function runWorkerFlowerAndApiaryAutomation(input: {
  readonly flowerBackyard?: FlowerBackyardState;
  readonly balanceVnd: number;
  readonly waterLevel: number;
  readonly waterSource: 'clean' | 'well';
  readonly tasks: {
    readonly water: boolean;
    readonly harvest: boolean;
    readonly plant: boolean;
    readonly sell: boolean;
    readonly expandPlot: boolean;
    readonly prioritizeRestaurant: boolean;
  };
  readonly bistroFridge?: Readonly<Record<string, number>>;
  readonly bistroFridgeCapacity?: number;
  readonly bistroDecor?: { readonly cyclesLeft: number; readonly flowerName: string | null };
}): {
  readonly flowerBackyard: FlowerBackyardState;
  readonly balanceVnd: number;
  readonly waterLevel: number;
  readonly bistroFridge?: Record<string, number>;
  readonly bistroDecor?: { readonly cyclesLeft: number; readonly flowerName: string | null };
  readonly summaryParts: string[];
} {
  let fb = normalizeFlowerBackyardState(input.flowerBackyard);
  let balance = input.balanceVnd;
  let water = input.waterLevel;
  let fridge = input.bistroFridge ? { ...input.bistroFridge } : undefined;
  let decor = input.bistroDecor ? { ...input.bistroDecor } : undefined;

  let harvestedPlots = 0;
  let plantedPlots = 0;
  let wateredPlots = 0;
  let collectedHoney = 0;
  let stockedHives = 0;
  let soldVnd = 0;

  // 1. Harvest blooming flowers & clear dead flower beds
  if (input.tasks.harvest) {
    const nextBundles = { ...fb.flowerBundles };
    let totalHarvested = fb.totalFlowersHarvested;
    const nextPlots = fb.plots.map((p) => {
      if (!p.flowerId) return p;
      if (p.dead) return createEmptyFlowerPlot(p.index);
      const spec = FLOWERS[p.flowerId];
      if (!spec || p.stage < spec.growCycles) return p;
      nextBundles[spec.id] = (nextBundles[spec.id] ?? 0) + spec.yieldBundles;
      totalHarvested += spec.yieldBundles;
      harvestedPlots += 1;
      return createEmptyFlowerPlot(p.index);
    });
    fb = { ...fb, plots: nextPlots, flowerBundles: nextBundles, totalFlowersHarvested: totalHarvested };
  }

  // 2. Expand flower plots if enabled & affordable
  if (input.tasks.expandPlot && fb.unlockedPlots < MAX_FLOWER_PLOTS) {
    const expPrice = nextFlowerPlotPrice(fb.unlockedPlots);
    if (balance >= expPrice) {
      balance -= expPrice;
      const idx = fb.unlockedPlots + 1;
      fb = {
        ...fb,
        unlockedPlots: idx,
        plots: [...fb.plots, createEmptyFlowerPlot(idx)],
      };
    }
  }

  // 3. Plant empty flower beds (use owned seeds first, then buy best affordable seeds)
  if (input.tasks.plant) {
    const flowerPriority: readonly FlowerId[] = input.tasks.prioritizeRestaurant
      ? ['orchid', 'jasmine', 'lavender', 'rose', 'sunflower', 'daisy']
      : ['orchid', 'lavender', 'jasmine', 'rose', 'sunflower', 'daisy'];
    const seeds = { ...fb.seedPackets };
    const nextPlots = fb.plots.map((p) => {
      if (p.flowerId !== null) return p;
      let chosen: FlowerId | null = flowerPriority.find((id) => (seeds[id] ?? 0) > 0) ?? null;
      if (!chosen) {
        const affordable = flowerPriority.find((id) => balance >= FLOWERS[id].packetPriceVnd);
        if (affordable) {
          const spec = FLOWERS[affordable];
          balance -= spec.packetPriceVnd;
          seeds[affordable] = (seeds[affordable] ?? 0) + spec.packetSize;
          chosen = affordable;
        }
      }
      if (!chosen) return p;
      seeds[chosen] = (seeds[chosen] ?? 1) - 1;
      plantedPlots += 1;
      return { ...p, flowerId: chosen, stage: 0, watered: false, dryCycles: 0, dead: false };
    });
    fb = { ...fb, seedPackets: seeds, plots: nextPlots };
  }

  // 4. Water flower beds
  if (input.tasks.water) {
    const nextPlots = fb.plots.map((p) => {
      if (!p.flowerId || p.dead || p.watered) return p;
      if (input.waterSource !== 'well' && water < 1) return p;
      if (input.waterSource !== 'well') water -= 1;
      wateredPlots += 1;
      return { ...p, watered: true, dryCycles: 0 };
    });
    fb = { ...fb, plots: nextPlots };
  }

  // 5. Apiary care: stock empty beehives if affordable, then collect honey/wax/royal jelly
  if (input.tasks.plant) {
    const nextHives = fb.hives.map((h) => {
      if (h.hasColony || balance < BEE_COLONY_PRICE) return h;
      balance -= BEE_COLONY_PRICE;
      stockedHives += 1;
      return { ...h, hasColony: true };
    });
    fb = { ...fb, hives: nextHives };
  }

  if (input.tasks.harvest && fb.hives.length > 0) {
    let rawSum = 0;
    let fruitSum = 0;
    let waxSum = 0;
    let jellySum = 0;
    const nextHives = fb.hives.map((h) => {
      rawSum += h.rawHoneyStored;
      fruitSum += h.fruitHoneyStored;
      waxSum += h.beeswaxStored;
      jellySum += h.royalJellyStored;
      return { ...h, rawHoneyStored: 0, fruitHoneyStored: 0, beeswaxStored: 0, royalJellyStored: 0 };
    });
    const totalItems = rawSum + fruitSum + waxSum + jellySum;
    if (totalItems > 0) {
      collectedHoney = rawSum + fruitSum;
      fb = {
        ...fb,
        hives: nextHives,
        totalHoneyCollected: fb.totalHoneyCollected + collectedHoney,
        apiaryProducts: {
          ...fb.apiaryProducts,
          raw_honey: (fb.apiaryProducts.raw_honey ?? 0) + rawSum,
          fruit_honey: (fb.apiaryProducts.fruit_honey ?? 0) + fruitSum,
          beeswax: (fb.apiaryProducts.beeswax ?? 0) + waxSum,
          royal_jelly: (fb.apiaryProducts.royal_jelly ?? 0) + jellySum,
        },
      };
    }
  }

  // 6. Auto-supply Bistro fridge & table vase when prioritizeRestaurant is active
  if (input.tasks.prioritizeRestaurant && fridge) {
    const nextBundles = { ...fb.flowerBundles };
    if (decor && decor.cyclesLeft <= 0) {
      const decorFlower = (['daisy', 'sunflower', 'rose', 'lavender', 'jasmine', 'orchid'] as const).find(
        (id) => (nextBundles[id] ?? 0) > 0,
      );
      if (decorFlower) {
        nextBundles[decorFlower] = (nextBundles[decorFlower] ?? 1) - 1;
        decor = { cyclesLeft: BISTRO_DECOR_CYCLES_PER_BUNDLE, flowerName: FLOWERS[decorFlower].name };
      }
    }
    const transfer = transferFlowerAndApiaryToBistroFridge(
      fridge,
      nextBundles,
      fb.apiaryProducts,
      input.bistroFridgeCapacity,
    );
    fridge = transfer.fridge;
    fb = { ...fb, flowerBundles: transfer.nextBundles, apiaryProducts: transfer.nextProducts };
  }

  // 7. Auto-sell remaining flower bundles & apiary products if tasks.sell is enabled
  if (input.tasks.sell) {
    let earned = 0;
    for (const [fId, qty] of Object.entries(fb.flowerBundles)) {
      const spec = FLOWERS[fId as FlowerId];
      if (spec && qty > 0) earned += spec.basePricePerBundleVnd * qty;
    }
    for (const [pId, qty] of Object.entries(fb.apiaryProducts)) {
      const meta = APIARY_PRODUCT_META[pId as ApiaryProductId];
      if (meta && qty > 0) earned += meta.unitPriceVnd * qty;
    }
    if (earned > 0) {
      balance += earned;
      soldVnd = earned;
      fb = { ...fb, flowerBundles: {}, apiaryProducts: {} };
    }
  }

  const summaryParts: string[] = [];
  if (harvestedPlots > 0) summaryParts.push(`thu ${harvestedPlots} luống hoa`);
  if (plantedPlots > 0) summaryParts.push(`trồng ${plantedPlots} luống hoa`);
  if (wateredPlots > 0) summaryParts.push(`tưới ${wateredPlots} luống hoa`);
  if (stockedHives > 0) summaryParts.push(`thả ${stockedHives} đàn ong`);
  if (collectedHoney > 0) summaryParts.push(`thu ${collectedHoney} hũ mật ong`);
  if (soldVnd > 0) summaryParts.push(`bán hoa/mật (+${soldVnd.toLocaleString('en-US')}đ)`);

  return {
    flowerBackyard: fb,
    balanceVnd: balance,
    waterLevel: water,
    bistroFridge: fridge,
    bistroDecor: decor,
    summaryParts,
  };
}
