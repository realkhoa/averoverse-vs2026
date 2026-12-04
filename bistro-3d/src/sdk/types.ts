import type {
  MarketHistoryPoint,
  MarketItemSnapshot,
} from '@averoverse-market';
import type {
  RestaurantConfigSpec,
  RestaurantDishSpec,
  RestaurantStaffMember,
  RestaurantState,
  StaffRank,
  StaffRankMeta,
  StaffTraitSpec,
} from '@averoverse-restaurant';
import type {
  BuildAssetSpec,
  DecorCatalogItem,
  SurfaceCatalogItem,
} from '@averoverse-spatial';
import type {
  AuthUser,
  GardenNeighborSummary,
  GardenWorldInfo,
} from '@averoverse-shared/types';

/**
 * @file bistro-3d/src/sdk/types.ts
 * @brief Lightweight client DTOs aligned with averoverse Worker API & GameSessionDO without importing gardenEngine runtime.
 */

export interface ShippingBinItem {
  id: string;
  cropId: string;
  name: string;
  weightKg: number;
  appearancePct?: number;
  isOverripe?: boolean;
  unitPriceVnd?: number;
}

export interface BistroGardenSnapshot {
  cycle: number;
  season: 'rainy' | 'dry';
  balanceVnd: number;
  shippingBin: ShippingBinItem[];
  restaurant?: RestaurantState;
  lastTickMs?: number;
}

export interface MarketOverviewPayload {
  cycle: number;
  world?: GardenWorldInfo;
  baselineQty: number;
  spreadPct: number;
  items: MarketItemSnapshot[];
  historyByItem: Record<string, MarketHistoryPoint[]>;
}

export interface GameCatalogResponse {
  cycleDurationMs: number;
  seasonLengthCycles: number;
  rushHourWindowMs: number;
  restaurantDishes: Record<string, RestaurantDishSpec>;
  staffTraits?: StaffTraitSpec[];
  staffRanks?: Record<StaffRank, StaffRankMeta>;
  restaurantConfig: RestaurantConfigSpec;
  buildCatalog?: BuildAssetSpec[];
  decorCatalog?: DecorCatalogItem[];
  surfaceCatalog?: SurfaceCatalogItem[];
}

export interface GameStateResponse {
  ownerId: string;
  actor: string;
  isAuthenticated: boolean;
  world: GardenWorldInfo;
  state: BistroGardenSnapshot;
  neighbors: GardenNeighborSummary[];
  market: MarketOverviewPayload;
}

export interface RestaurantActionResponse {
  ok: boolean;
  world: GardenWorldInfo;
  state: BistroGardenSnapshot;
  market?: MarketOverviewPayload;
  actionLog: string;
  actionMeta?: {
    hired?: RestaurantStaffMember;
    [key: string]: unknown;
  };
}

export interface VisitRestaurantResponse {
  world: GardenWorldInfo;
  owner: {
    ownerId: string;
    username: string;
    displayName: string;
  };
  state: BistroGardenSnapshot;
}

export type { AuthUser, GardenNeighborSummary, GardenWorldInfo, MarketHistoryPoint, MarketItemSnapshot, RestaurantState };
