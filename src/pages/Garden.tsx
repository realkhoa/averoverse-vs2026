import { useEffect, useState } from 'react';
import {
  Sprout,
  Droplets,
  CloudRain,
  Sun,
  Wind,
  Bug,
  ShoppingBag,
  Package,
  Lock,
  Bird,
  Wrench,
  RotateCcw,
  Users,
  Eye,
  ArrowLeft,
  Volume2,
  VolumeX,
} from 'lucide-react';
import wetThemeUrl from '../../music/Afternoon_at_the_Dock_Wet Theme.mp3';
import dryThemeUrl from '../../music/Noon_at_the_Orchard_Dry Theme.mp3';
import { useBackgroundMusic } from '../hooks/useBackgroundMusic';
import {
  buyMissingCoopMaterials,
  buyMissingDuckMaterials,
  CHICKEN_SPECIES,
  cleanChickenCoopBedding,
  cleanDuckCoopBedding,
  clearCropFromPlot,
  computeExpandCoopSlotPrice,
  computeExpandDuckSlotPrice,
  computeExpandFishCagePrice,
  computeExpandPlotPrice,
  computeHarvestUnitPrice,
  computeMissingCoopMaterialsCost,
  computeMissingDuckMaterialsCost,
  computePlotPlantCapacity,
  COOP_BUILD_CYCLES,
  COOP_INCUBATE_COST,
  COOP_INCUBATE_CYCLES,
  COOP_INCUBATE_EGGS,
  COOP_LABOR_AND_EXTRAS_COST,
  COOP_MATERIALS,
  createEmptyPlot,
  createInitialGardenState,
  CROPS,
  CYCLE_DURATION_MS,
  DUCK_BUILD_CYCLES,
  DUCK_COOP_MATERIALS,
  DUCK_INCUBATE_COST,
  DUCK_INCUBATE_CYCLES,
  DUCK_INCUBATE_EGGS,
  DUCK_LABOR_AND_EXTRAS_COST,
  DUCK_SPECIES,
  estimateHarvestWeightKg,
  estimateSeedHarvestCount,
  expandChickenCoopSlot,
  expandDuckCoopSlot,
  expandFishPondCage,
  feedChickenSlot,
  feedDuckSlot,
  feedFishCage,
  FISH_POND_BUILD_CYCLES,
  FISH_POND_PUMP_CYCLES,
  FISH_SPECIES,
  formatCropHarvestStages,
  getChickenCoopState,
  getCoopSlots,
  getCropStageMilestones,
  getDuckCoopState,
  getDuckSlots,
  getFarmWorkerState,
  getFishPondCages,
  getFishPondState,
  getOwnedCoopMaterialQty,
  getPlotPlantCount,
  getSeedsPerPlant,
  harvestChickenSlot,
  harvestDuckSlot,
  harvestFishCage,
  hireFarmWorker,
  MAX_ANNUAL_PLOTS,
  MAX_COOP_SLOTS,
  MAX_DUCK_SLOTS,
  MAX_FISH_CAGES,
  MAX_PERENNIAL_PLOTS,
  MAX_WETLAND_PLOTS,
  setPlotWorkerConfig,
  SHOP_PRICES,
  startChickenCoopConstruction,
  startChickenIncubation,
  startDuckCoopConstruction,
  startDuckIncubation,
  startFishPondConstruction,
  startFishPondPumping,
  stockChickenSlot,
  stockDuckSlot,
  stockFishCage,
  toggleFarmWorkerAutoRenew,
  toggleFarmWorkerTask,
  transferShippingBinToFridge,
  treatFishPondSeasonWater,
  treatNewFishPond,
  type AttachmentKind,
  type ChickenFlockType,
  type CropSpec,
  type DuckFlockType,
  type GardenPlot,
  type GardenState,
  type PlotZone,
  type StarterTool,
} from '../garden/gardenEngine';
import {
  activityRequiresFishingRod,
  collectWorldTrap,
  DEFAULT_WORLD_ITEMS,
  deployWorldTrap,
  getActivityStaminaCost,
  getWorldActivityLabel,
  getWorldState,
  performWorldActivity,
  shipWorldBagToBin,
  WORLD_LOCATIONS,
  WORLD_MAX_NETS,
  WORLD_MAX_TRAPS,
  WORLD_TOOL_PRICES,
  WORLD_TRAP_CYCLES,
  type WorldItemSpec,
  type WorldLocationId,
  type WorldTrapKind,
} from '../garden/worldEngine';
import { CropIcon } from '../garden/CropIcon';
import {
  fetchMarketOverview,
  fetchMyGarden,
  recordMarketTrade,
  saveMyGarden,
  visitNeighborGarden,
} from '../services/workerApi';
import type { GardenNeighborSummary } from '../../shared/types';
import { getQueryParam, setQueryParams } from '../utils/urlState';

/**
 * @file src/pages/Garden.tsx
 * @brief Complete AveroVerse Garden simulation workspace built strictly inside Garden.tsx with Visual Studio 2026 Fluent UI.
 */

const STORAGE_KEY = 'averoverse_garden_state_v1';
const GUEST_ID_KEY = 'averoverse_garden_guest_id';

/**
 * @brief Returns or creates a persistent local guest ID for unauthenticated garden sync.
 * @return Stable guest ID string.
 */
function getOrCreateGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_KEY);
    if (existing) return existing;
    const created = `guest-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(GUEST_ID_KEY, created);
    return created;
  } catch {
    return 'guest-default';
  }
}

const STARTER_TOOLS: Array<{ id: StarterTool; label: string }> = [
  { id: 'hoe', label: 'Cuốc' },
  { id: 'shovel', label: 'Xẻng' },
  { id: 'pickaxe', label: 'Cúp' },
  { id: 'axe', label: 'Rìu' },
  { id: 'watering_can', label: 'Bình tưới' },
];

/**
 * @brief Formats a VND integer amount with thousand separators.
 * @param vnd Amount in VND.
 * @return Formatted currency string.
 */
function formatVnd(vnd: number): string {
  return `${Math.round(vnd).toLocaleString('en-US')} đ`;
}

/**
 * @brief Formats a WeatherEvent code into a Vietnamese weather label.
 * @param weather WeatherEvent value.
 * @return Human-readable Vietnamese weather label.
 */
function formatWeatherLabel(weather: GardenState['weather']): string {
  switch (weather) {
    case 'sunny':
      return 'Nắng';
    case 'rain':
      return 'Mưa';
    case 'hail':
      return 'Mưa đá';
    case 'tornado':
      return 'Lốc xoáy';
    case 'locust':
      return 'Dịch châu chấu';
  }
}

/**
 * @brief Renders a crisp Visual Studio-style icon badge for a plot attachment (net, sprinkler, trellis).
 * @param kind AttachmentKind ('net' | 'trellis' | 'sprinkler').
 * @return Styled icon span element with descriptive tooltip.
 */
function AttachmentIcon({ kind }: { kind: AttachmentKind }) {
  if (kind === 'net') {
    return (
      <span
        title="Lưới che (+10% mọc, chống sâu & châu chấu)"
        className="inline-flex h-4 w-4 items-center justify-center rounded-sm border border-accent/50 bg-accent/15 text-accent"
      >
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.3">
          <rect x="2" y="2" width="12" height="12" rx="1" />
          <path d="M6 2v12M10 2v12M2 6h12M2 10h12" />
        </svg>
      </span>
    );
  }
  if (kind === 'sprinkler') {
    return (
      <span
        title="Máy phun nước tự động"
        className="inline-flex h-4 w-4 items-center justify-center rounded-sm border border-info/50 bg-info/15 text-info"
      >
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
          <path d="M8 14V8M5 8h6" />
          <path d="M5 5L3 3M8 5V2M11 5l2-2" />
        </svg>
      </span>
    );
  }
  return (
    <span
      title="Giàn leo"
      className="inline-flex h-4 w-4 items-center justify-center rounded-sm border border-warning/50 bg-warning/15 text-warning"
    >
      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
        <path d="M4 2v12M12 2v12M4 5h8M4 9h8M4 13h8" />
      </svg>
    </span>
  );
}

/**
 * @brief Renders the complete self-contained AveroVerse Garden workspace.
 * @return Garden JSX element.
 */
export function Garden() {
  const [state, setState] = useState<GardenState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as GardenState;
    } catch {
      // Ignore corrupt storage
    }
    return createInitialGardenState();
  });

  const [subTab, setSubTab] = useState<'garden' | 'world' | 'town' | 'shipping' | 'neighbors'>(() => {
    const val = getQueryParam('gtab');
    return val === 'garden' || val === 'world' || val === 'town' || val === 'shipping' || val === 'neighbors'
      ? val
      : 'garden';
  });
  const [zoneTab, setZoneTab] = useState<PlotZone | 'pond' | 'coop' | 'duck'>(() => {
    const val = getQueryParam('gzone');
    return val === 'annual' ||
      val === 'perennial' ||
      val === 'wetland' ||
      val === 'pond' ||
      val === 'coop' ||
      val === 'duck'
      ? val
      : 'annual';
  });
  const [worldLoc, setWorldLoc] = useState<WorldLocationId>(() => {
    const val = getQueryParam('wloc');
    return val === 'irrigation_lake' || val === 'community_forest' || val === 'primary_forest' || val === 'riverbank'
      ? val
      : 'irrigation_lake';
  });
  const [townTab, setTownTab] = useState<'seeds' | 'nursery' | 'supplies' | 'upgrades'>(() => {
    const val = getQueryParam('tcat');
    return val === 'seeds' || val === 'nursery' || val === 'supplies' || val === 'upgrades'
      ? val
      : 'seeds';
  });
  const [townZoneFilter, setTownZoneFilter] = useState<'all' | 'annual' | 'wetland' | 'trellis'>('all');
  const [townSearch, setTownSearch] = useState<string>('');
  const [activeTool, setActiveTool] = useState<StarterTool>('hoe');
  const [selectedPlotId, setSelectedPlotId] = useState<string>(
    () => getQueryParam('gplot') || 'annual-1',
  );
  const [selectedCropToPlant, setSelectedCropToPlant] = useState<string>('cabbage');
  const [selectedFishSpecies, setSelectedFishSpecies] = useState<string>('tilapia');
  const [crops, setCrops] = useState<Record<string, CropSpec>>(CROPS);
  const [worldItems, setWorldItems] = useState<Record<string, WorldItemSpec>>(DEFAULT_WORLD_ITEMS);
  const [useNurseryTray, setUseNurseryTray] = useState<boolean>(true);
  const [countdownText, setCountdownText] = useState<string>('12:00');
  const [neighbors, setNeighbors] = useState<GardenNeighborSummary[]>([]);
  const [visitingOwner, setVisitingOwner] = useState<{
    ownerId: string;
    username: string;
    displayName: string;
  } | null>(null);
  const [worldNextTickAt, setWorldNextTickAt] = useState<number>(() => Date.now() + CYCLE_DURATION_MS);
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [hydratedFromServer, setHydratedFromServer] = useState(false);
  const [marketMultipliers, setMarketMultipliers] = useState<Record<string, number>>({});
  const {
    muted: musicMuted,
    setMuted: setMusicMuted,
    toggleMuted: toggleMusicMuted,
    volume: musicVolume,
    setVolume: setMusicVolume,
  } = useBackgroundMusic({
    trackUrl: state.season === 'rainy' ? wetThemeUrl : dryThemeUrl,
    storagePrefix: 'averoverse_garden_music',
  });

  const isVisiting = visitingOwner !== null;

  /**
   * @brief Loads player garden, D1 crop catalog, D1 world items, and shared server world clock from Cloudflare D1.
   */
  const syncWithServer = async () => {
    try {
      const data = await fetchMyGarden(guestId);
      setState(data.state);
      setNeighbors(data.neighbors);
      if (data.crops && Object.keys(data.crops).length > 0) {
        setCrops(data.crops);
      }
      if (data.worldItems && Object.keys(data.worldItems).length > 0) {
        setWorldItems(data.worldItems);
      }
      setWorldNextTickAt(Date.now() + data.world.remainingMs);
      setHydratedFromServer(true);
      void fetchMarketOverview()
        .then((mkt) => {
          const map: Record<string, number> = {};
          for (const it of mkt.items) {
            map[it.itemId] = it.multiplier;
          }
          setMarketMultipliers(map);
        })
        .catch(() => {});
    } catch {
      setHydratedFromServer(true);
    }
  };

  useEffect(() => {
    const visitId = getQueryParam('visit');
    if (visitId) {
      void visitNeighborGarden(visitId)
        .then((res) => {
          setVisitingOwner(res.owner);
          setState(res.state);
          if (res.crops && Object.keys(res.crops).length > 0) {
            setCrops(res.crops);
          }
          setWorldNextTickAt(Date.now() + res.world.remainingMs);
          setHydratedFromServer(true);
          void fetchMyGarden(guestId)
            .then((me) => {
              setNeighbors(me.neighbors);
              if (me.worldItems && Object.keys(me.worldItems).length > 0) {
                setWorldItems(me.worldItems);
              }
            })
            .catch(() => {
              // Ignore neighbor list error while visiting
            });
        })
        .catch(() => {
          void syncWithServer();
        });
    } else {
      void syncWithServer();
    }
  }, []);

  /**
   * @brief Syncs Garden sub-tab, zone, Town category tab, World location, selected plot, and visiting neighbor ID to URL query parameters.
   */
  useEffect(() => {
    setQueryParams({
      gtab: subTab,
      gzone: zoneTab,
      wloc: subTab === 'world' ? worldLoc : null,
      tcat: subTab === 'town' ? townTab : null,
      gplot: selectedPlotId,
      visit: visitingOwner?.ownerId ?? null,
    });
  }, [subTab, zoneTab, worldLoc, townTab, selectedPlotId, visitingOwner]);

  /**
   * @brief Persists local fallback and syncs changes to Cloudflare D1 when not visiting.
   */
  useEffect(() => {
    if (isVisiting) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
    if (!hydratedFromServer) return;
    const handle = window.setTimeout(() => {
      void saveMyGarden(guestId, state, state.logs[0]).catch(() => {
        // Ignore transient network errors
      });
    }, 400);
    return () => window.clearTimeout(handle);
  }, [state, isVisiting, hydratedFromServer, guestId]);

  /**
   * @brief Tracks the shared server 12-minute cycle countdown and re-syncs when a new cycle begins.
   */
  useEffect(() => {
    const timer = window.setInterval(() => {
      const remMs = worldNextTickAt - Date.now();
      if (remMs <= 0) {
        if (visitingOwner) {
          void visitNeighborGarden(visitingOwner.ownerId).then((res) => {
            setState(res.state);
            if (res.crops && Object.keys(res.crops).length > 0) {
              setCrops(res.crops);
            }
            setWorldNextTickAt(Date.now() + res.world.remainingMs);
          });
        } else {
          void syncWithServer();
        }
      } else {
        const remSec = Math.max(0, Math.ceil(remMs / 1000));
        const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
        const ss = String(remSec % 60).padStart(2, '0');
        setCountdownText(`${mm}:${ss}`);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [worldNextTickAt, visitingOwner]);

  const selectedPlot = state.plots.find((p) => p.id === selectedPlotId) ?? state.plots[0];

  /**
   * @brief Appends a log line and updates a specific plot immutably.
   * @param plotId Target plot ID.
   * @param updater Plot transform function.
   * @param logMessage Optional activity log entry.
   * @param statePatch Optional top-level state changes.
   */
  const updatePlot = (
    plotId: string,
    updater: (plot: GardenPlot) => GardenPlot,
    logMessage?: string,
    statePatch?: Partial<GardenState>,
  ) => {
    setState((prev) => ({
      ...prev,
      ...statePatch,
      plots: prev.plots.map((p) => (p.id === plotId ? updater(p) : p)),
      logs: logMessage ? [logMessage, ...prev.logs].slice(0, 30) : prev.logs,
    }));
  };

  /**
   * @brief Refills the watering can using clean water (paid) or well water (free).
   */
  const handleRefillWater = () => {
    if (state.waterSource === 'clean' && state.balanceVnd < SHOP_PRICES.cleanWaterRefill) {
      setState((prev) => ({ ...prev, logs: ['Không đủ tiền mua nước sạch!', ...prev.logs].slice(0, 30) }));
      return;
    }
    setState((prev) => ({
      ...prev,
      balanceVnd: prev.waterSource === 'clean' ? prev.balanceVnd - SHOP_PRICES.cleanWaterRefill : prev.balanceVnd,
      waterLevel: prev.maxWater,
      logs: [
        prev.waterSource === 'well'
          ? 'Đã múc đầy bình từ giếng (Miễn phí).'
          : `Đã nạp nước sạch (-${formatVnd(SHOP_PRICES.cleanWaterRefill)}).`,
        ...prev.logs,
      ].slice(0, 30),
    }));
  };

  /**
   * @brief Waters the currently selected plot.
   */
  const handleWaterPlot = () => {
    if (!selectedPlot || !selectedPlot.cropId) return;
    if (state.waterSource === 'clean' && state.waterLevel <= 0) {
      setState((prev) => ({ ...prev, logs: ['Bình hết nước! Hãy nạp nước sạch hoặc đào giếng.', ...prev.logs].slice(0, 30) }));
      return;
    }
    updatePlot(
      selectedPlot.id,
      (p) => ({ ...p, wateredThisCycle: true, dryCycles: 0 }),
      `Đã tưới nước Plot #${selectedPlot.index}.`,
      state.waterSource === 'clean' ? { waterLevel: Math.max(0, state.waterLevel - 1) } : undefined,
    );
  };

  /**
   * @brief Plants a crop or perennial tree on the selected plot.
   */
  const handlePlant = () => {
    if (!selectedPlot || selectedPlot.cropId) return;
    const spec = crops[selectedCropToPlant];
    if (!spec || spec.zone !== selectedPlot.zone) return;
    if (!selectedPlot.tilled && selectedPlot.zone === 'annual') {
      setState((prev) => ({ ...prev, logs: ['Hãy dùng Cuốc để cuốc đất trước khi gieo!', ...prev.logs].slice(0, 30) }));
      return;
    }
    if (spec.needsTrellis && !selectedPlot.attachments.includes('trellis')) {
      setState((prev) => ({ ...prev, logs: [`${spec.name} cần gắn Giàn leo trước khi trồng!`, ...prev.logs].slice(0, 30) }));
      return;
    }

    const invKey = `seed_${spec.id}`;
    const availableSeeds = state.inventory[invKey] ?? 0;
    if (availableSeeds <= 0) {
      setState((prev) => ({ ...prev, logs: [`Hết giống ${spec.name}! Hãy vào Thị trấn mua thêm.`, ...prev.logs].slice(0, 30) }));
      return;
    }

    const capacity = spec.isPerennial ? 1 : computePlotPlantCapacity(spec.spacingCm);
    const usedSeeds = Math.min(availableSeeds, capacity);
    const trays = state.inventory.nurseryTray ?? 0;
    const actuallyUsedTray = !spec.isPerennial && useNurseryTray && trays > 0;
    const survivalFactor = spec.isPerennial ? 1 : actuallyUsedTray ? 1 : 0.72;
    const plantCount = Math.max(1, Math.round(usedSeeds * survivalFactor));
    const densityPct = Math.max(1, Math.round((plantCount / capacity) * 100));
    const remainingSeeds = availableSeeds - usedSeeds;

    const nextInv = { ...state.inventory, [invKey]: remainingSeeds };
    if (actuallyUsedTray) {
      nextInv.nurseryTray = trays - 1;
    }

    updatePlot(
      selectedPlot.id,
      (p) => ({
        ...p,
        cropId: spec.id,
        stage: spec.isPerennial ? 1 : 0,
        usedTray: actuallyUsedTray,
        densityPct,
        plantCount,
        fruitCount: spec.isPerennial ? 12 : 0,
        appearancePct: 100,
        dryCycles: 0,
        hasPest: false,
        wasPestBitten: false,
        hasFruit: Boolean(spec.isPerennial),
        fruitTimer: 0,
        harvestCount: 0,
      }),
      `Đã gieo ${usedSeeds.toLocaleString()} hạt ${spec.name} trên Plot #${selectedPlot.index} → Mọc ${plantCount.toLocaleString()}/${capacity.toLocaleString()} cây (${densityPct}%). Còn lại: ${remainingSeeds.toLocaleString()} hạt.`,
      { inventory: nextInv },
    );
  };

  /**
   * @brief Harvests mature crops (normal or overripe for seeds) into the Shipping Bin.
   * @param forSeeds Whether to harvest at seed stage (1/10 base price + bonus seed packet).
   */
  const handleHarvest = (forSeeds = false) => {
    if (!selectedPlot || !selectedPlot.cropId) return;
    const spec = crops[selectedPlot.cropId];
    if (!spec) return;

    if (spec.isPerennial) {
      if (!selectedPlot.hasFruit) return;
      const weightKg = estimateHarvestWeightKg(spec, selectedPlot);
      const unitPrice = computeHarvestUnitPrice(spec, selectedPlot, false);
      const item = {
        id: `harv-${Date.now()}`,
        cropId: spec.id,
        name: spec.name,
        weightKg,
        appearancePct: selectedPlot.appearancePct,
        isOverripe: false,
        unitPriceVnd: unitPrice,
      };
      updatePlot(
        selectedPlot.id,
        (p) => ({ ...p, hasFruit: false, fruitCount: 0, fruitTimer: 0 }),
        `Thu hoạch ${selectedPlot.fruitCount || 12} quả (${weightKg}kg) ${spec.name} vào Shipping Bin.`,
        { shippingBin: [...state.shippingBin, item] },
      );
      return;
    }

    const readyHarvest = selectedPlot.stage >= spec.harvestCycles;
    const readySeed = spec.seedCycles !== null && selectedPlot.stage >= spec.seedCycles;
    if (!readyHarvest && !forSeeds) return;
    if (forSeeds && !readySeed) return;

    const weightKg = estimateHarvestWeightKg(spec, selectedPlot);
    const harvestedSeeds = forSeeds ? estimateSeedHarvestCount(spec, selectedPlot) : 0;

    const pricePerKg = computeHarvestUnitPrice(spec, selectedPlot, forSeeds);

    const item = {
      id: `harv-${Date.now()}`,
      cropId: spec.id,
      name: forSeeds ? `${spec.name} (Lấy hạt)` : spec.name,
      weightKg,
      appearancePct: selectedPlot.appearancePct,
      isOverripe: forSeeds,
      unitPriceVnd: pricePerKg,
    };

    const nextInv = { ...state.inventory };
    if (forSeeds && harvestedSeeds > 0) {
      nextInv[`seed_${spec.id}`] = (nextInv[`seed_${spec.id}`] ?? 0) + harvestedSeeds;
    }

    const nextHarvestCount = selectedPlot.harvestCount + 1;
    const dies = forSeeds || nextHarvestCount >= spec.maxHarvests;

    updatePlot(
      selectedPlot.id,
      (p) =>
        dies
          ? clearCropFromPlot(p)
          : { ...p, stage: Math.max(1, spec.harvestCycles - 6), harvestCount: nextHarvestCount },
      forSeeds
        ? `Thu hạt ${spec.name} (+${harvestedSeeds.toLocaleString()} hạt từ ${getPlotPlantCount(spec, selectedPlot).toLocaleString()} cây) & chuyển thân cây vào Shipping Bin (giá 1/10).`
        : `Thu hoạch ${weightKg}kg ${spec.name} (Ngoại hình ${selectedPlot.appearancePct}%${!spec.isPerennial && selectedPlot.wasPestBitten ? ', từng bị sâu cắn -10% giá' : ''}) vào Shipping Bin.`,
      { shippingBin: [...state.shippingBin, item], inventory: nextInv },
    );
  };

  /**
   * @brief Purchases an item or service from Town and deducts VND.
   * @param itemKey Inventory key or special action.
   * @param cost Price in VND.
   * @param label Display name for activity log.
   * @param qty Quantity added to inventory.
   */
  const buyItem = (itemKey: string, cost: number, label: string, qty = 1) => {
    if (state.balanceVnd < cost) {
      setState((prev) => ({ ...prev, logs: [`Không đủ tiền mua ${label} (cần ${formatVnd(cost)}).`, ...prev.logs].slice(0, 30) }));
      return;
    }
    setState((prev) => ({
      ...prev,
      balanceVnd: prev.balanceVnd - cost,
      inventory: {
        ...prev.inventory,
        [itemKey]: (prev.inventory[itemKey] ?? 0) + qty,
      },
      logs: [`Đã mua ${qty}x ${label} (-${formatVnd(cost)}).`, ...prev.logs].slice(0, 30),
    }));
  };

  /**
   * @brief Attaches a plot accessory (net, trellis, sprinkler) from inventory onto the selected plot.
   * @param kind AttachmentKind.
   */
  const attachToPlot = (kind: AttachmentKind) => {
    if (!selectedPlot || selectedPlot.attachments.includes(kind)) return;
    const invCount = state.inventory[kind] ?? 0;
    if (invCount <= 0) {
      setState((prev) => ({ ...prev, logs: [`Chưa có phụ kiện ${kind} trong túi. Hãy mua ở Thị trấn!`, ...prev.logs].slice(0, 30) }));
      return;
    }
    const canAutoWater =
      kind === 'sprinkler' && (state.waterSource === 'well' || state.waterLevel > 0);
    updatePlot(
      selectedPlot.id,
      (p) => ({
        ...p,
        attachments: [...p.attachments, kind],
        ...(kind === 'net' ? { hasPest: false } : {}),
        ...(canAutoWater ? { wateredThisCycle: true, dryCycles: 0 } : {}),
      }),
      `Đã gắn ${kind} lên Plot #${selectedPlot.index}.`,
      { inventory: { ...state.inventory, [kind]: invCount - 1 } },
    );
  };

  /**
   * @brief Sells all items inside the Shipping Bin using live market multipliers and credits VND to balance.
   */
  const handleShipAll = () => {
    if (state.shippingBin.length === 0) return;
    const totalEarned = state.shippingBin.reduce((sum, item) => {
      const mult = marketMultipliers[item.cropId] ?? 1;
      return sum + Math.round(item.weightKg * item.unitPriceVnd * mult);
    }, 0);
    const aggregated = new Map<string, number>();
    for (const item of state.shippingBin) {
      aggregated.set(item.cropId, (aggregated.get(item.cropId) ?? 0) + item.weightKg);
    }
    const tradeLines = Array.from(aggregated.entries()).map(([itemId, qty]) => ({ itemId, qty }));
    if (tradeLines.length > 0) {
      void recordMarketTrade('sell', tradeLines)
        .then((mkt) => {
          const map: Record<string, number> = {};
          for (const it of mkt.items) {
            map[it.itemId] = it.multiplier;
          }
          setMarketMultipliers(map);
        })
        .catch(() => {});
    }
    setState((prev) => ({
      ...prev,
      balanceVnd: prev.balanceVnd + totalEarned,
      shippingBin: [],
      logs: [`Shipping Bin đã bán xong (theo giá Market): +${formatVnd(totalEarned)}!`, ...prev.logs].slice(0, 30),
    }));
  };

  const zonePlots = state.plots.filter((p) => p.zone === zoneTab);
  const perennialPlotCount = state.plots.filter((p) => p.zone === 'perennial').length;
  const wetlandPlotCount = state.plots.filter((p) => p.zone === 'wetland').length;
  const fishPond = getFishPondState(state);
  const chickenCoop = getChickenCoopState(state);
  const duckCoop = getDuckCoopState(state);
  const farmWorker = getFarmWorkerState(state);
  const availableCropsForZone = Object.values(crops).filter((c) => c.zone === selectedPlot?.zone);

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 font-semibold text-success">
            <Sprout className="h-4 w-4" />
            <span>AveroVerse Garden</span>
          </span>

          <span className="badge badge-sm badge-neutral font-mono text-warning font-bold">
            {formatVnd(state.balanceVnd)}
          </span>

          <span className="flex items-center gap-1 font-mono text-[11px]">
            <span>Server Cycle #{state.cycle}</span>
            <span className="opacity-60">({countdownText})</span>
          </span>

          <span className="flex items-center gap-1 text-[11px]">
            {state.season === 'rainy' ? (
              <CloudRain className="h-3.5 w-3.5 text-info" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-warning" />
            )}
            <span>
              Mùa {state.season === 'rainy' ? 'Mưa (+25%)' : 'Khô (-10%)'} ·{' '}
              <strong className={state.weather === 'locust' ? 'text-error' : ''}>
                {formatWeatherLabel(state.weather)}
              </strong>
            </span>
          </span>

          <span className="flex items-center gap-1 text-[11px]">
            <Droplets className="h-3.5 w-3.5 text-info" />
            <span>
              {state.waterSource === 'well' ? 'Giếng (∞)' : `Nước sạch (${state.waterLevel}/${state.maxWater})`}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="join">
            <button
              type="button"
              onClick={() => setSubTab('garden')}
              className={`btn btn-xs h-6 min-h-0 join-item px-2.5 text-[11px] ${
                subTab === 'garden' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              Vườn
            </button>
            <button
              type="button"
              onClick={() => setSubTab('world')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2.5 text-[11px] ${
                subTab === 'world' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <span>Thế giới</span>
              <span className="font-mono text-[9px] opacity-80">
                ({getWorldState(state).stamina}/{getWorldState(state).maxStamina})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('town')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2.5 text-[11px] ${
                subTab === 'town' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <ShoppingBag className="h-3 w-3" />
              <span>Thị trấn</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('shipping')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2.5 text-[11px] ${
                subTab === 'shipping' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <Package className="h-3 w-3" />
              <span>Shipping Bin ({state.shippingBin.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('neighbors');
                if (!isVisiting) void syncWithServer();
              }}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2.5 text-[11px] ${
                subTab === 'neighbors' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <Users className="h-3 w-3" />
              <span>Hàng xóm ({neighbors.length})</span>
            </button>
          </div>
          <div className="flex items-center gap-1 rounded-sm border border-base-300 bg-base-100/70 px-1.5 py-0.5">
            <button
              type="button"
              onClick={toggleMusicMuted}
              className="btn btn-ghost btn-xs h-5 w-5 min-h-0 p-0"
              title={
                musicMuted
                  ? `Bật nhạc nền (${state.season === 'rainy' ? 'Mùa Mưa' : 'Mùa Khô'})`
                  : `Tắt nhạc nền (${state.season === 'rainy' ? 'Mùa Mưa' : 'Mùa Khô'})`
              }
            >
              {musicMuted || musicVolume <= 0 ? (
                <VolumeX className="h-3 w-3 opacity-60" />
              ) : (
                <Volume2 className="h-3 w-3 text-info" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.02}
              value={musicMuted ? 0 : musicVolume}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMusicVolume(next);
                if (next > 0 && musicMuted) {
                  setMusicMuted(false);
                }
              }}
              aria-label="Âm lượng nhạc nền"
              title={`Âm lượng: ${Math.round((musicMuted ? 0 : musicVolume) * 100)}%`}
              className="range range-xs range-info w-14"
            />
          </div>
          {!isVisiting && (
            <button
              type="button"
              onClick={() => setState(createInitialGardenState())}
              className="btn btn-ghost btn-xs h-6 w-6 p-0"
              title="Reset Garden"
            >
              <RotateCcw className="h-3 w-3 opacity-65" />
            </button>
          )}
        </div>
      </div>

      {/* Visiting Neighbor Read-Only Banner */}
      {isVisiting && visitingOwner && (
        <div className="flex items-center justify-between gap-2 border-b border-info/40 bg-info/15 px-3 py-1.5 text-xs">
          <span className="flex items-center gap-1.5 font-medium">
            <Eye className="h-3.5 w-3.5 text-info" />
            <span>
              Đang ghé thăm vườn của <strong>{visitingOwner.displayName}</strong> (@{visitingOwner.username}) — Chế độ chỉ xem
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setVisitingOwner(null);
              void syncWithServer();
            }}
            className="btn btn-xs btn-primary h-5 min-h-0 gap-1 rounded-sm"
          >
            <ArrowLeft className="h-3 w-3" />
            <span>Về vườn của mình</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Pane: Starter Tools & Selected Plot Inspector */}
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-r border-base-300 bg-base-200/50 p-2.5 gap-2.5">
          {/* Starter Tools */}
          <div className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider opacity-70">
              <span className="flex items-center gap-1">
                <Wrench className="h-3 w-3" /> Starter Tools
              </span>
              <button
                type="button"
                onClick={handleRefillWater}
                className="text-info hover:underline normal-case font-normal"
              >
                Refill nước
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {STARTER_TOOLS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTool(t.id)}
                  className={`btn btn-xs h-6 min-h-0 px-2 rounded-sm text-[11px] ${
                    activeTool === t.id ? 'btn-primary' : 'btn-ghost border border-base-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Selected Plot Inspector */}
          {selectedPlot && (
            <div className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-2">
              <div className="flex items-center justify-between border-b border-base-300 pb-1">
                <span className="font-semibold">
                  Plot #{selectedPlot.index} ({selectedPlot.zone})
                </span>
                <span className="font-mono text-[10px] opacity-70">
                  {selectedPlot.zone === 'perennial' ? '200m²' : '2x5m'} · Phì: {selectedPlot.fertility}x
                </span>
              </div>

              {selectedPlot.cropId ? (
                (() => {
                  const spec = crops[selectedPlot.cropId];
                  const plantCount = getPlotPlantCount(spec, selectedPlot);
                  const capacity = computePlotPlantCapacity(spec.spacingCm);
                  const estKg = estimateHarvestWeightKg(spec, selectedPlot);
                  const estUnitPrice = computeHarvestUnitPrice(spec, selectedPlot, false);
                  const estSeeds = estimateSeedHarvestCount(spec, selectedPlot);
                  return (
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2 font-semibold text-primary">
                        <span className="flex items-center gap-2 min-w-0">
                          <CropIcon
                            cropId={spec.id}
                            iconSvg={spec.iconSvg}
                            iconUrl={spec.iconUrl}
                            zone={spec.zone}
                            size="md"
                            title={spec.name}
                          />
                          <span className="truncate">{spec.name}</span>
                        </span>
                        <span className="shrink-0">
                          Stage {selectedPlot.stage}/{spec.isPerennial ? 100 : spec.harvestCycles}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 font-mono text-[10px] opacity-85">
                        <div>
                          Số cây: {spec.isPerennial ? '1 cây' : `${plantCount.toLocaleString()}/${capacity.toLocaleString()} cây`}
                        </div>
                        <div>Cách nhau: {spec.spacingCm}cm</div>
                        <div>
                          {spec.isPerennial
                            ? `Quả sẵn: ${selectedPlot.hasFruit ? selectedPlot.fruitCount || 12 : 0} quả`
                            : `Thu hoạch: ${selectedPlot.stage >= spec.harvestCycles ? 'Sẵn sàng' : `${Math.round((selectedPlot.stage / spec.harvestCycles) * 100)}%`}`}
                        </div>
                        <div>Mật độ: {selectedPlot.densityPct}%</div>
                        <div>
                          Thu bán: ~{estKg.toLocaleString()} kg ({formatVnd(estKg * estUnitPrice)})
                        </div>
                        <div>
                          Thu hạt:{' '}
                          {estSeeds > 0
                            ? `~${estSeeds.toLocaleString()} hạt (${getSeedsPerPlant(spec).toLocaleString()}/cây)`
                            : 'Không thu hạt'}
                        </div>
                        <div>Ngoại hình: {selectedPlot.appearancePct}%</div>
                        <div>Khô: {selectedPlot.dryCycles} cycle</div>
                        <div>Tưới: {selectedPlot.wateredThisCycle ? 'Rồi' : 'Chưa'}</div>
                      </div>
                      <div className="rounded-sm border border-base-300 bg-base-200/50 px-2 py-1 space-y-0.5 text-[10px] font-mono">
                        <div className="font-semibold text-[10px] opacity-75">Mốc thu hoạch:</div>
                        {getCropStageMilestones(spec).map((m) => {
                          const isPrimaryMilestone =
                            m.requiredStage === spec.harvestCycles ||
                            (Boolean(spec.isPerennial) && m.stageLabel.includes(String(spec.harvestCycles)));
                          const isSeedMilestone = spec.seedCycles !== null && m.requiredStage === spec.seedCycles;
                          const plotEstimate = isPrimaryMilestone
                            ? `~${estKg.toLocaleString()} kg`
                            : isSeedMilestone
                              ? `~${estSeeds.toLocaleString()} hạt`
                              : null;
                          const isReady =
                            m.requiredStage !== null
                              ? selectedPlot.stage >= m.requiredStage
                              : m.stageLabel.includes(String(spec.harvestCycles)) && selectedPlot.hasFruit;
                          return (
                            <div key={m.stageLabel} className="flex items-center justify-between gap-2">
                              <span className={isReady ? 'text-success font-semibold' : 'opacity-85'}>
                                {m.stageLabel}: {m.yieldLabel}
                                {plotEstimate ? ` · ${plotEstimate}` : ''}
                              </span>
                              {isReady && <span className="text-success font-semibold">Sẵn sàng</span>}
                            </div>
                          );
                        })}
                      </div>
                      {selectedPlot.zone === 'perennial' && selectedPlot.cropId && state.hasBirds && (
                        <div className="flex items-center gap-1 text-success text-[11px] font-semibold">
                          <Bird className="h-3.5 w-3.5" /> Đang có chim đậu (giúp ăn bớt sâu)
                        </div>
                      )}
                      {selectedPlot.hasPest && (
                        <div className="flex items-center gap-1 text-error text-[11px] font-semibold">
                          <Bug className="h-3.5 w-3.5" /> Có sâu! Cần bắt sâu / xịt thuốc
                        </div>
                      )}
                      {!spec.isPerennial && selectedPlot.wasPestBitten && (
                        <div className="text-warning text-[11px] font-medium">
                          Đã từng bị sâu cắn: giá bán bị giảm 10% (không thể bán full giá)
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1 pt-1">
                        <button type="button" onClick={handleWaterPlot} className="btn btn-xs btn-info h-6 min-h-0 rounded-sm">
                          Tưới nước
                        </button>
                        {!selectedPlot.topFertilized && (
                          <button
                            type="button"
                            onClick={() => {
                              const cnt = state.inventory.topFertilizer ?? 0;
                              if (cnt <= 0) return;
                              updatePlot(
                                selectedPlot.id,
                                (p) => ({ ...p, topFertilized: true }),
                                `Đã bón thúc Plot #${selectedPlot.index}.`,
                                { inventory: { ...state.inventory, topFertilizer: cnt - 1 } },
                              );
                            }}
                            disabled={(state.inventory.topFertilizer ?? 0) <= 0}
                            className="btn btn-xs btn-outline h-6 min-h-0 rounded-sm"
                          >
                            Bón thúc ({state.inventory.topFertilizer ?? 0})
                          </button>
                        )}
                        {selectedPlot.zone === 'perennial' && selectedPlot.cropId && state.hasBirds && (
                        <div className="flex items-center gap-1 text-success text-[11px] font-semibold">
                          <Bird className="h-3.5 w-3.5" /> Đang có chim đậu (giúp ăn bớt sâu)
                        </div>
                      )}
                      {selectedPlot.hasPest && (
                          <button
                            type="button"
                            onClick={() =>
                              updatePlot(
                                selectedPlot.id,
                                (p) => ({ ...p, hasPest: false }),
                                `Đã bắt sâu trên Plot #${selectedPlot.index}.`,
                              )
                            }
                            className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm"
                          >
                            Bắt sâu
                          </button>
                        )}
                        {(spec.isPerennial ? selectedPlot.hasFruit : selectedPlot.stage >= spec.harvestCycles) && (
                          <button
                            type="button"
                            onClick={() => handleHarvest(false)}
                            className="btn btn-xs btn-success h-6 min-h-0 rounded-sm"
                          >
                            Thu hoạch
                          </button>
                        )}
                        {spec.seedCycles && selectedPlot.stage >= spec.seedCycles && (
                          <button
                            type="button"
                            onClick={() => handleHarvest(true)}
                            className="btn btn-xs btn-secondary h-6 min-h-0 rounded-sm"
                          >
                            Lấy hạt
                          </button>
                        )}
                        {spec.isPerennial && selectedPlot.hasFruit && (
                          <button
                            type="button"
                            onClick={() =>
                              updatePlot(
                                selectedPlot.id,
                                (p) => ({ ...p, hasFruit: false, stage: Math.min(100, p.stage + 1) }),
                                `Đã vặt quả dưỡng cây ${spec.name} (+1 Stage).`,
                              )
                            }
                            className="btn btn-xs btn-ghost border border-base-300 h-6 min-h-0 rounded-sm"
                          >
                            Vặt quả dưỡng cây
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="space-y-2 text-[11px]">
                  <div className="opacity-70">
                    Trạng thái: {selectedPlot.tilled ? 'Đã cuốc đất' : 'Chưa cuốc'} ·{' '}
                    {selectedPlot.baseFertilized ? 'Đã bón lót' : 'Chưa bón lót'}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {!selectedPlot.tilled && selectedPlot.zone === 'annual' && (
                      <button
                        type="button"
                        onClick={() =>
                          updatePlot(selectedPlot.id, (p) => ({ ...p, tilled: true }), `Đã cuốc đất Plot #${selectedPlot.index}.`)
                        }
                        className="btn btn-xs btn-primary h-6 min-h-0 rounded-sm"
                      >
                        Cuốc đất
                      </button>
                    )}
                    {!selectedPlot.baseFertilized && (
                      <button
                        type="button"
                        disabled={(state.inventory.baseFertilizer ?? 0) <= 0}
                        onClick={() => {
                          const cnt = state.inventory.baseFertilizer ?? 0;
                          if (cnt <= 0) return;
                          updatePlot(
                            selectedPlot.id,
                            (p) => ({ ...p, baseFertilized: true, fertility: Math.round((p.fertility + 0.1) * 100) / 100 }),
                            `Đã bón lót cải tạo đất Plot #${selectedPlot.index}.`,
                            { inventory: { ...state.inventory, baseFertilizer: cnt - 1 } },
                          );
                        }}
                        className="btn btn-xs btn-outline h-6 min-h-0 rounded-sm"
                      >
                        Bón lót ({state.inventory.baseFertilizer ?? 0})
                      </button>
                    )}
                  </div>

                  {/* Plant selector */}
                  <div className="border-t border-base-300 pt-2 space-y-1.5">
                    <select
                      value={selectedCropToPlant}
                      onChange={(e) => setSelectedCropToPlant(e.target.value)}
                      className="select select-xs h-6 min-h-0 w-full rounded-sm border-base-300 bg-base-200 text-[11px]"
                    >
                      {availableCropsForZone.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Còn: {(state.inventory[`seed_${c.id}`] ?? 0).toLocaleString()} {c.isPerennial ? 'cây' : 'hạt'})
                        </option>
                      ))}
                    </select>
                    {(() => {
                      const chosen = crops[selectedCropToPlant];
                      if (!chosen) return null;
                      const cap = chosen.isPerennial ? 1 : computePlotPlantCapacity(chosen.spacingCm);
                      return (
                        <div className="space-y-1 font-mono text-[10px]">
                          <div className="flex items-center gap-1.5 font-sans font-semibold text-[11px]">
                            <CropIcon
                              cropId={chosen.id}
                              iconSvg={chosen.iconSvg}
                              iconUrl={chosen.iconUrl}
                              zone={chosen.zone}
                              size="sm"
                              title={chosen.name}
                            />
                            <span className="truncate">{chosen.name}</span>
                          </div>
                          <div className="opacity-75">
                            Cách nhau: {chosen.spacingCm}cm · Cần: {cap.toLocaleString()} {chosen.isPerennial ? 'cây' : 'hạt'}/plot (2x5m)
                          </div>
                          <div className="text-primary/90">{formatCropHarvestStages(chosen)}</div>
                        </div>
                      );
                    })()}
                    {selectedPlot.zone !== 'perennial' && (
                      <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useNurseryTray}
                          onChange={(e) => setUseNurseryTray(e.target.checked)}
                          className="checkbox checkbox-xs"
                        />
                        <span>Dùng rổ ươm (Có: {state.inventory.nurseryTray ?? 0})</span>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={handlePlant}
                      disabled={isVisiting}
                      className="btn btn-xs btn-success w-full h-6 min-h-0 rounded-sm"
                    >
                      {isVisiting ? 'Đang xem vườn hàng xóm' : 'Gieo / Trồng ngay'}
                    </button>
                  </div>
                </div>
              )}

              {/* Per-Plot Worker Config */}
              <div className="border-t border-base-300 pt-2 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                  Cấu hình Nhân viên (Plot #{selectedPlot.index})
                </div>
                <select
                  disabled={isVisiting}
                  value={selectedPlot.workerCropId ?? ''}
                  onChange={(e) =>
                    setState((prev) =>
                      setPlotWorkerConfig(prev, selectedPlot.id, {
                        workerCropId: e.target.value || null,
                      }),
                    )
                  }
                  className="select select-xs h-6 min-h-0 w-full rounded-sm border-base-300 bg-base-200 text-[10px]"
                >
                  <option value="">Tự động chọn cây ROI cao nhất</option>
                  {availableCropsForZone.map((c) => (
                    <option key={c.id} value={c.id}>
                      Chỉ định trồng: {c.name}
                    </option>
                  ))}
                </select>
                <div className="join w-full">
                  <button
                    type="button"
                    disabled={isVisiting}
                    onClick={() =>
                      setState((prev) =>
                        setPlotWorkerConfig(prev, selectedPlot.id, { workerHarvestMode: 'sell' }),
                      )
                    }
                    className={`btn btn-xs h-6 min-h-0 join-item flex-1 text-[10px] ${
                      (selectedPlot.workerHarvestMode ?? 'sell') === 'sell'
                        ? 'btn-primary'
                        : 'btn-ghost border border-base-300'
                    }`}
                  >
                    Thu hoạch để bán
                  </button>
                  <button
                    type="button"
                    disabled={isVisiting || selectedPlot.zone === 'perennial'}
                    onClick={() =>
                      setState((prev) =>
                        setPlotWorkerConfig(prev, selectedPlot.id, { workerHarvestMode: 'seed' }),
                      )
                    }
                    className={`btn btn-xs h-6 min-h-0 join-item flex-1 text-[10px] ${
                      selectedPlot.workerHarvestMode === 'seed'
                        ? 'btn-warning'
                        : 'btn-ghost border border-base-300'
                    }`}
                  >
                    Thu hoạch lấy hạt
                  </button>
                </div>
              </div>

              {/* Plot Attachments */}
              <div className="border-t border-base-300 pt-2 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                  Phụ kiện Plot ({selectedPlot.attachments.join(', ') || 'Không có'})
                </div>
                <div className="flex flex-wrap gap-1">
                  {(['net', 'trellis', 'sprinkler'] as AttachmentKind[]).map((att) => (
                    <button
                      key={att}
                      type="button"
                      disabled={isVisiting || selectedPlot.attachments.includes(att) || (state.inventory[att] ?? 0) <= 0}
                      onClick={() => attachToPlot(att)}
                      className="btn btn-xs btn-ghost border border-base-300 h-6 min-h-0 gap-1 px-1.5 text-[10px] rounded-sm"
                    >
                      <AttachmentIcon kind={att} />
                      <span>
                        {att === 'net' ? 'Lưới che' : att === 'sprinkler' ? 'Máy phun' : 'Giàn leo'} ({state.inventory[att] ?? 0})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Farm Worker Automation */}
          <div className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-1 border-b border-base-300 pb-1">
              <span className="font-semibold text-xs">Nhân viên làm vườn</span>
              <span
                className={`badge badge-xs font-mono ${
                  farmWorker.hired ? 'badge-success' : 'badge-ghost border border-base-300'
                }`}
              >
                {farmWorker.hired ? `Còn ${farmWorker.cyclesRemaining}c` : 'Chưa thuê'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[10px]">
              {(
                [
                  { key: 'water', label: 'Tưới nước' },
                  { key: 'pest', label: 'Bắt sâu' },
                  { key: 'harvest', label: 'Thu hoạch' },
                  { key: 'plant', label: 'Trồng cây (ROI cao)' },
                  { key: 'fertilize', label: 'Bón lót & thúc' },
                  { key: 'sell', label: 'Tự bán hàng' },
                  { key: 'expandPlot', label: 'Mua thêm ô đất' },
                  { key: 'equipAttachments', label: 'Gắn full phụ kiện' },
                  { key: 'fishPond', label: 'Chăm sóc Hồ cá' },
                  { key: 'chickenCoop', label: 'Chăm sóc Chuồng gà' },
                  { key: 'duckCoop', label: 'Chăm sóc Chuồng vịt' },
                  { key: 'worldExplore', label: 'Khai phá Thế giới' },
                  { key: 'prioritizeRestaurant', label: 'Ưu tiên món Nhà hàng' },
                ] as const
              ).map((item) => (
                <label key={item.key} className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isVisiting}
                    checked={farmWorker.tasks[item.key]}
                    onChange={() => setState((prev) => toggleFarmWorkerTask(prev, item.key))}
                    className="checkbox checkbox-xs"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
              <input
                type="checkbox"
                disabled={isVisiting}
                checked={farmWorker.autoRenew}
                onChange={() => setState((prev) => toggleFarmWorkerAutoRenew(prev))}
                className="checkbox checkbox-xs"
              />
              <span>Tự gia hạn mỗi mùa ({formatVnd(SHOP_PRICES.hireWorker)})</span>
            </label>
            <button
              type="button"
              disabled={isVisiting || state.balanceVnd < SHOP_PRICES.hireWorker}
              onClick={() => setState((prev) => hireFarmWorker(prev))}
              className="btn btn-xs btn-primary w-full h-6 min-h-0 rounded-sm text-[10px]"
            >
              {farmWorker.hired ? '+ Gia hạn 1 mùa (10c)' : 'Thuê 1 mùa (10c)'} · {formatVnd(SHOP_PRICES.hireWorker)}
            </button>
          </div>

          {/* Activity Log */}
          <div className="rounded-sm border border-base-300 bg-base-100 p-2 flex-1 min-h-24 overflow-y-auto font-mono text-[10px] space-y-1">
            {state.logs.map((line, i) => (
              <div key={i} className="opacity-80 leading-tight">
                {line}
              </div>
            ))}
          </div>
        </aside>

        {/* Center Workspace */}
        <div className="flex-1 overflow-y-auto p-3">
          {subTab === 'garden' && (
            <div className="space-y-3">
              {/* Zone Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setZoneTab('annual');
                      setSelectedPlotId('annual-1');
                    }}
                    className={`btn btn-xs h-6 min-h-0 rounded-sm ${zoneTab === 'annual' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                  >
                    Vườn chính ({state.unlockedAnnualPlots}/{MAX_ANNUAL_PLOTS} plots)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoneTab('perennial');
                      setSelectedPlotId('perennial-1');
                      setSelectedCropToPlant('mango');
                    }}
                    className={`btn btn-xs h-6 min-h-0 rounded-sm ${zoneTab === 'perennial' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                  >
                    Bãi lâu năm ({perennialPlotCount}/{MAX_PERENNIAL_PLOTS} plots)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoneTab('wetland');
                      setSelectedPlotId('wetland-1');
                      setSelectedCropToPlant('water_spinach');
                    }}
                    className={`btn btn-xs h-6 min-h-0 rounded-sm ${zoneTab === 'wetland' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                  >
                    Bãi ngập nước ({wetlandPlotCount}/{MAX_WETLAND_PLOTS} plots)
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoneTab('pond')}
                    className={`btn btn-xs h-6 min-h-0 gap-1 rounded-sm ${zoneTab === 'pond' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                  >
                    {fishPond.status === 'locked' ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Droplets className="h-3 w-3 text-info" />
                    )}
                    <span>Hồ cá</span>
                    {(fishPond.status === 'building' || fishPond.status === 'pumping') && (
                      <span className="font-mono text-[9px] text-warning">({fishPond.cyclesRemaining}c)</span>
                    )}
                    {(fishPond.status === 'needs_treatment' || fishPond.needsSeasonTreatment) && (
                      <span className="font-mono text-[9px] text-warning">(Xử lý)</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoneTab('coop')}
                    className={`btn btn-xs h-6 min-h-0 gap-1 rounded-sm ${zoneTab === 'coop' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                  >
                    {chickenCoop.status === 'locked' ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Bird className="h-3 w-3 text-warning" />
                    )}
                    <span>Chuồng gà</span>
                    {chickenCoop.status === 'building' && (
                      <span className="font-mono text-[9px] text-warning">({chickenCoop.cyclesRemaining}c)</span>
                    )}
                    {chickenCoop.needsBedding && (
                      <span className="font-mono text-[9px] text-warning">(Trấu)</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoneTab('duck')}
                    className={`btn btn-xs h-6 min-h-0 gap-1 rounded-sm ${zoneTab === 'duck' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                  >
                    {duckCoop.status === 'locked' ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Droplets className="h-3 w-3 text-info" />
                    )}
                    <span>Chuồng vịt</span>
                    {duckCoop.status === 'building' && (
                      <span className="font-mono text-[9px] text-warning">({duckCoop.cyclesRemaining}c)</span>
                    )}
                    {duckCoop.needsBedding && (
                      <span className="font-mono text-[9px] text-warning">(Rửa rãnh)</span>
                    )}
                  </button>
                </div>

                {zoneTab === 'annual' && state.unlockedAnnualPlots < MAX_ANNUAL_PLOTS && (() => {
                  const expandPrice = computeExpandPlotPrice(state.unlockedAnnualPlots);
                  return (
                    <button
                      type="button"
                      disabled={isVisiting || state.balanceVnd < expandPrice}
                      onClick={() => {
                        if (isVisiting || state.balanceVnd < expandPrice) return;
                        const nextIdx = state.unlockedAnnualPlots + 1;
                        setState((prev) => ({
                          ...prev,
                          balanceVnd: prev.balanceVnd - expandPrice,
                          unlockedAnnualPlots: nextIdx,
                          plots: [...prev.plots, createEmptyPlot('annual', nextIdx)],
                          logs: [`Đã mở rộng thêm Plot #${nextIdx} (-${formatVnd(expandPrice)}).`, ...prev.logs].slice(0, 30),
                        }));
                      }}
                      className="btn btn-xs btn-outline btn-primary h-6 min-h-0 rounded-sm"
                    >
                      + Mở rộng Plot ({formatVnd(expandPrice)})
                    </button>
                  );
                })()}
                {zoneTab === 'perennial' && perennialPlotCount < MAX_PERENNIAL_PLOTS && (() => {
                  const expandPrice = computeExpandPlotPrice(perennialPlotCount, 'perennial');
                  return (
                    <button
                      type="button"
                      disabled={isVisiting || state.balanceVnd < expandPrice}
                      onClick={() => {
                        if (isVisiting || state.balanceVnd < expandPrice) return;
                        const nextIdx = perennialPlotCount + 1;
                        setState((prev) => ({
                          ...prev,
                          balanceVnd: prev.balanceVnd - expandPrice,
                          plots: [...prev.plots, createEmptyPlot('perennial', nextIdx)],
                          logs: [`Đã mở rộng thêm Bãi lâu năm Plot #${nextIdx} (-${formatVnd(expandPrice)}).`, ...prev.logs].slice(0, 30),
                        }));
                      }}
                      className="btn btn-xs btn-outline btn-primary h-6 min-h-0 rounded-sm"
                    >
                      + Mở rộng Bãi lâu năm ({formatVnd(expandPrice)})
                    </button>
                  );
                })()}
                {zoneTab === 'wetland' && wetlandPlotCount < MAX_WETLAND_PLOTS && (() => {
                  const expandPrice = computeExpandPlotPrice(wetlandPlotCount, 'wetland');
                  return (
                    <button
                      type="button"
                      disabled={isVisiting || state.balanceVnd < expandPrice}
                      onClick={() => {
                        if (isVisiting || state.balanceVnd < expandPrice) return;
                        const nextIdx = wetlandPlotCount + 1;
                        setState((prev) => ({
                          ...prev,
                          balanceVnd: prev.balanceVnd - expandPrice,
                          plots: [...prev.plots, createEmptyPlot('wetland', nextIdx)],
                          logs: [`Đã mở rộng thêm Bãi ngập nước Plot #${nextIdx} (-${formatVnd(expandPrice)}).`, ...prev.logs].slice(0, 30),
                        }));
                      }}
                      className="btn btn-xs btn-outline btn-primary h-6 min-h-0 rounded-sm"
                    >
                      + Mở rộng Bãi ngập nước ({formatVnd(expandPrice)})
                    </button>
                  );
                })()}
              </div>

              {state.weather === 'locust' && (
                <div className="flex items-center gap-2 rounded-sm border border-error/50 bg-error/15 px-2.5 py-1.5 text-[11px] text-error font-semibold">
                  <Bug className="h-3.5 w-3.5 shrink-0" />
                  <span>Dịch châu chấu đang hoành hành! Các plot không căng lưới che đã bị ăn sạch.</span>
                </div>
              )}

              {state.hasBirds && (
                <div className="flex items-center gap-2 rounded-sm border border-success/40 bg-success/10 px-2.5 py-1 text-[11px]">
                  <Bird className="h-3.5 w-3.5 text-success" />
                  <span>Vườn cây lâu năm đang thu hút chim ăn bớt sâu bệnh cho các plot!</span>
                </div>
              )}

              {zoneTab === 'duck' ? (
                <div className="rounded-sm border border-base-300 bg-base-200/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-2">
                    <div className="flex items-center gap-2">
                      <Droplets className="h-4 w-4 text-info" />
                      <div>
                        <div className="font-semibold text-xs">Khu vực Chuồng Vịt & Ấp Nở Vịt Con</div>
                        <div className="text-[10px] opacity-70">
                          Nền bê tông dốc 1.5–2% thoát nước + tường thấp lưới B40 + mái tôn + thiết bị ({DUCK_BUILD_CYCLES} cycle). Có Hồ cá (+10% sản lượng).
                        </div>
                      </div>
                    </div>
                    <span
                      className={`badge badge-sm font-mono ${
                        duckCoop.status === 'ready'
                          ? duckCoop.needsBedding
                            ? 'badge-warning'
                            : 'badge-success'
                          : 'badge-info badge-outline'
                      }`}
                    >
                      {duckCoop.status === 'locked' && 'Chưa xây'}
                      {duckCoop.status === 'building' && `Đang xây (${duckCoop.cyclesRemaining}/${DUCK_BUILD_CYCLES}c)`}
                      {duckCoop.status === 'ready' && (duckCoop.needsBedding ? 'Cần rửa rãnh/trấu' : 'Hoạt động tốt')}
                    </span>
                  </div>

                  {duckCoop.status === 'locked' && (() => {
                    const missingCost = computeMissingDuckMaterialsCost(state);
                    const allReady = missingCost === 0;
                    const groups: Array<{ id: 'A' | 'B' | 'C' | 'D'; title: string }> = [
                      { id: 'A', title: 'A. Phần nền & thoát nước (Dốc 1.5–2%)' },
                      { id: 'B', title: 'B. Phần tường thấp & lưới B40' },
                      { id: 'C', title: 'C. Phần mái tôn & khung thép' },
                      { id: 'D', title: 'D. Thiết bị chăn nuôi' },
                    ];
                    return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                          {groups.map((grp) => (
                            <div key={grp.id} className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-1.5">
                              <div className="font-semibold text-[11px] text-primary border-b border-base-300 pb-1">
                                {grp.title}
                              </div>
                              <div className="space-y-1">
                                {DUCK_COOP_MATERIALS.filter((m) => m.group === grp.id).map((mat) => {
                                  const owned = getOwnedCoopMaterialQty(state, mat.key);
                                  const enough = owned >= mat.requiredQty;
                                  const missing = Math.max(0, mat.requiredQty - owned);
                                  return (
                                    <div key={mat.key} className="flex items-center justify-between gap-2 text-[10px]">
                                      <span className="truncate">
                                        {mat.name} ({formatVnd(mat.unitPriceVnd)}/{mat.unit})
                                      </span>
                                      <div className="flex items-center gap-1.5 shrink-0 font-mono">
                                        <span className={enough ? 'text-success font-semibold' : 'text-warning'}>
                                          {owned}/{mat.requiredQty} {mat.unit}
                                        </span>
                                        {!enough && (
                                          <button
                                            type="button"
                                            disabled={isVisiting || state.balanceVnd < missing * mat.unitPriceVnd}
                                            onClick={() => buyItem(mat.key, missing * mat.unitPriceVnd, mat.name, missing)}
                                            className="btn btn-xs btn-outline h-5 min-h-0 px-1.5 rounded-sm text-[9px]"
                                          >
                                            +{missing}
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 p-2.5">
                          <div className="text-[11px] space-y-0.5">
                            <div>
                              Vật liệu còn thiếu: <strong className="font-mono text-warning">{formatVnd(missingCost)}</strong> · Nhân công & tạo dốc nền:{' '}
                              <strong className="font-mono">{formatVnd(DUCK_LABOR_AND_EXTRAS_COST)}</strong>
                            </div>
                            <div className="text-[10px] opacity-70">
                              Chuồng vịt hoàn thiện gồm 3 ô nuôi (mở rộng tối đa {MAX_DUCK_SLOTS} ô) + Lò ấp vịt con.
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {missingCost > 0 && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < missingCost}
                                onClick={() => setState((prev) => buyMissingDuckMaterials(prev))}
                                className="btn btn-xs btn-warning h-7 min-h-0 rounded-sm"
                              >
                                Mua nhanh đủ 4 nhóm · {formatVnd(missingCost)}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={
                                isVisiting ||
                                !allReady ||
                                state.balanceVnd < DUCK_LABOR_AND_EXTRAS_COST
                              }
                              onClick={() => setState((prev) => startDuckCoopConstruction(prev))}
                              className="btn btn-xs btn-primary h-7 min-h-0 rounded-sm"
                            >
                              Khởi công ({DUCK_BUILD_CYCLES}c) · {formatVnd(DUCK_LABOR_AND_EXTRAS_COST)}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {duckCoop.status === 'building' && (
                    <div className="rounded-sm border border-info/40 bg-base-100 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>Đang thi công Chuồng vịt (nền thoát nước D90 + tường lưới + mái tôn)...</span>
                        <span className="font-mono text-info">
                          {DUCK_BUILD_CYCLES - duckCoop.cyclesRemaining}/{DUCK_BUILD_CYCLES} cycle (Còn {duckCoop.cyclesRemaining}c)
                        </span>
                      </div>
                      <progress
                        className="progress progress-info w-full h-2"
                        value={DUCK_BUILD_CYCLES - duckCoop.cyclesRemaining}
                        max={DUCK_BUILD_CYCLES}
                      />
                    </div>
                  )}

                  {duckCoop.status === 'ready' && (() => {
                    const slots = getDuckSlots(duckCoop);
                    const nextSlotPrice = computeExpandDuckSlotPrice(slots.length);
                    const eggsInStock = state.inventory.duck_egg_stock ?? 0;
                    const ducklings = state.inventory.duck_chicks ?? 0;
                    const incubator = duckCoop.incubator;
                    return (
                      <div className="space-y-3">
                        <div className="rounded-sm border border-success/40 bg-base-100 p-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5 text-[11px]">
                            <div className="font-semibold text-success">
                              Chuồng vịt đang hoạt động · Độ sạch: {duckCoop.cleanlinessPct}%
                              {fishPond.status === 'ready' && ' · Bonus Hồ cá (+10% sản lượng)'}
                            </div>
                            <div className="font-mono text-[10px] opacity-80">
                              Kho trứng vịt ấp: {eggsInStock} quả · Vịt con đã nở: {ducklings} con
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {duckCoop.needsBedding && (
                              <button
                                type="button"
                                disabled={isVisiting}
                                onClick={() => setState((prev) => cleanDuckCoopBedding(prev))}
                                className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm text-[10px]"
                              >
                                Rửa rãnh & thay trấu ({(state.inventory.mat_rice_husk ?? 0) >= 1 ? '1 m³ trấu' : '350,000 đ'})
                              </button>
                            )}
                            {slots.length < MAX_DUCK_SLOTS && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < nextSlotPrice}
                                onClick={() => setState((prev) => expandDuckCoopSlot(prev))}
                                className="btn btn-xs btn-outline btn-info h-6 min-h-0 rounded-sm text-[10px]"
                              >
                                + Mở ô vịt #{slots.length + 1} · {formatVnd(nextSlotPrice)}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="rounded-sm border border-warning/40 bg-warning/5 p-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] space-y-0.5">
                            <div className="font-semibold text-warning">Lò ấp nở Vịt con giống</div>
                            <div className="text-[10px] opacity-80">
                              {incubator?.active
                                ? `Đang ấp ${incubator.eggsUsed} trứng vịt · Còn ${incubator.cyclesRemaining}/${incubator.totalCycles} cycle (~85% nở thành vịt con)`
                                : `Đưa ${DUCK_INCUBATE_EGGS} trứng vịt vào ấp (${DUCK_INCUBATE_CYCLES} cycle, phí sưởi ${formatVnd(DUCK_INCUBATE_COST)}) → Vịt con miễn phí thả chuồng!`}
                            </div>
                          </div>
                          {!incubator?.active && (
                            <button
                              type="button"
                              disabled={
                                isVisiting ||
                                eggsInStock < DUCK_INCUBATE_EGGS ||
                                state.balanceVnd < DUCK_INCUBATE_COST
                              }
                              onClick={() => setState((prev) => startDuckIncubation(prev))}
                              className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm text-[10px]"
                            >
                              Ấp {DUCK_INCUBATE_EGGS} trứng vịt · {formatVnd(DUCK_INCUBATE_COST)}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {slots.map((slot) => {
                            const spec = slot.flockType ? DUCK_SPECIES[slot.flockType] : null;
                            const meatReady =
                              slot.flockType === 'meat_duck' &&
                              spec !== null &&
                              slot.stage >= spec.harvestCycles;
                            return (
                              <div
                                key={slot.id}
                                className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1.5 text-[11px]"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-mono font-semibold">Ô vịt #{slot.index}</span>
                                  {spec ? (
                                    <span
                                      className={`badge badge-xs font-mono ${
                                        meatReady
                                          ? 'badge-success'
                                          : slot.fedThisCycle
                                            ? 'badge-info'
                                            : 'badge-warning'
                                      }`}
                                    >
                                      {meatReady
                                        ? 'Xuất chuồng'
                                        : slot.fedThisCycle
                                          ? 'Đã ăn'
                                          : `Đói (${slot.hungryCycles}/3c)`}
                                    </span>
                                  ) : (
                                    <span className="badge badge-xs badge-ghost">Trống</span>
                                  )}
                                </div>

                                {spec ? (
                                  <>
                                    <div className="font-semibold text-info truncate">{spec.name}</div>
                                    <div className="font-mono text-[10px] opacity-80">
                                      Đàn: {slot.birdCount} con · {slot.stage}/{spec.harvestCycles}c
                                      {slot.flockType === 'layer_duck'
                                        ? ` · Đẻ ${slot.batchesDone}/${spec.maxBatches} lứa`
                                        : ''}
                                    </div>
                                    <div className="flex gap-1 pt-0.5">
                                      {!slot.fedThisCycle && !meatReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting || state.balanceVnd < spec.feedCostPerCycle}
                                          onClick={() => setState((prev) => feedDuckSlot(prev, slot.id))}
                                          className="btn btn-xs btn-info flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Cho ăn · {formatVnd(spec.feedCostPerCycle)}
                                        </button>
                                      )}
                                      {meatReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting}
                                          onClick={() => setState((prev) => harvestDuckSlot(prev, slot.id))}
                                          className="btn btn-xs btn-success flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Xuất chuồng
                                        </button>
                                      )}
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex gap-1 pt-1">
                                    {(['layer_duck', 'meat_duck'] as DuckFlockType[]).map((ft) => {
                                      const fSpec = DUCK_SPECIES[ft];
                                      const useHatched = ducklings >= fSpec.birdCount;
                                      return (
                                        <button
                                          key={ft}
                                          type="button"
                                          disabled={
                                            isVisiting || (!useHatched && state.balanceVnd < fSpec.stockPrice)
                                          }
                                          onClick={() => setState((prev) => stockDuckSlot(prev, slot.id, ft))}
                                          className="btn btn-xs btn-outline btn-primary flex-1 h-6 min-h-0 rounded-sm text-[9px]"
                                        >
                                          {ft === 'layer_duck' ? 'Vịt đẻ' : 'Vịt thịt'} (
                                          {useHatched ? 'Vịt ấp' : formatVnd(fSpec.stockPrice)})
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : zoneTab === 'coop' ? (
                <div className="rounded-sm border border-base-300 bg-base-200/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-2">
                    <div className="flex items-center gap-2">
                      <Bird className="h-4 w-4 text-warning" />
                      <div>
                        <div className="font-semibold text-xs">Khu vực Chuồng Gà & Ấp Nở Gà Con</div>
                        <div className="text-[10px] opacity-70">
                          Chuẩn bị đủ 8 loại vật liệu + phí móng/rào sân/điện nước/nhân công ({formatVnd(COOP_LABOR_AND_EXTRAS_COST)}) → Xây {COOP_BUILD_CYCLES} cycle.
                        </div>
                      </div>
                    </div>
                    <span
                      className={`badge badge-sm font-mono ${
                        chickenCoop.status === 'ready'
                          ? chickenCoop.needsBedding
                            ? 'badge-warning'
                            : 'badge-success'
                          : 'badge-info badge-outline'
                      }`}
                    >
                      {chickenCoop.status === 'locked' && 'Chưa xây'}
                      {chickenCoop.status === 'building' && `Đang xây (${chickenCoop.cyclesRemaining}/${COOP_BUILD_CYCLES}c)`}
                      {chickenCoop.status === 'ready' && (chickenCoop.needsBedding ? 'Cần thay trấu' : 'Hoạt động tốt')}
                    </span>
                  </div>

                  {chickenCoop.status === 'locked' && (() => {
                    const missingCost = computeMissingCoopMaterialsCost(state);
                    const allMaterialsReady = missingCost === 0;
                    return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          {COOP_MATERIALS.map((mat) => {
                            const owned = getOwnedCoopMaterialQty(state, mat.key);
                            const enough = owned >= mat.requiredQty;
                            const missing = Math.max(0, mat.requiredQty - owned);
                            return (
                              <div
                                key={mat.key}
                                className={`rounded-sm border p-2 text-[11px] space-y-1 ${
                                  enough ? 'border-success/40 bg-success/5' : 'border-base-300 bg-base-100'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 font-semibold">
                                  <span className="truncate">{mat.name}</span>
                                  <span className={`font-mono text-[10px] ${enough ? 'text-success' : 'text-warning'}`}>
                                    {owned}/{mat.requiredQty} {mat.unit}
                                  </span>
                                </div>
                                <div className="font-mono text-[10px] opacity-70">
                                  {formatVnd(mat.unitPriceVnd)}/{mat.unit}
                                  {mat.key === 'cat_song' && ' (Hoặc xúc ở Bờ sông)'}
                                </div>
                                {!enough && (
                                  <button
                                    type="button"
                                    disabled={isVisiting || state.balanceVnd < missing * mat.unitPriceVnd}
                                    onClick={() => buyItem(mat.key, missing * mat.unitPriceVnd, `${mat.name}`, missing)}
                                    className="btn btn-xs btn-outline w-full h-5 min-h-0 rounded-sm text-[9px]"
                                  >
                                    Mua thiếu ({missing} {mat.unit}) · {formatVnd(missing * mat.unitPriceVnd)}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 p-2.5">
                          <div className="text-[11px] space-y-0.5">
                            <div>
                              Vật liệu còn thiếu: <strong className="font-mono text-warning">{formatVnd(missingCost)}</strong> · Công + móng + rào + điện nước:{' '}
                              <strong className="font-mono">{formatVnd(COOP_LABOR_AND_EXTRAS_COST)}</strong>
                            </div>
                            <div className="text-[10px] opacity-70">
                              Chuồng hoàn thiện gồm 3 ô nuôi (mở rộng tối đa {MAX_COOP_SLOTS} ô) + Lò ấp nở gà con từ trứng.
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {missingCost > 0 && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < missingCost}
                                onClick={() => setState((prev) => buyMissingCoopMaterials(prev))}
                                className="btn btn-xs btn-warning h-7 min-h-0 rounded-sm"
                              >
                                Mua nhanh đủ vật liệu · {formatVnd(missingCost)}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={
                                isVisiting ||
                                !allMaterialsReady ||
                                state.balanceVnd < COOP_LABOR_AND_EXTRAS_COST
                              }
                              onClick={() => setState((prev) => startChickenCoopConstruction(prev))}
                              className="btn btn-xs btn-primary h-7 min-h-0 rounded-sm"
                            >
                              Khởi công ({COOP_BUILD_CYCLES}c) · {formatVnd(COOP_LABOR_AND_EXTRAS_COST)}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {chickenCoop.status === 'building' && (
                    <div className="rounded-sm border border-info/40 bg-base-100 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>Đang thi công Chuồng gà & Rào sân thả...</span>
                        <span className="font-mono text-info">
                          {COOP_BUILD_CYCLES - chickenCoop.cyclesRemaining}/{COOP_BUILD_CYCLES} cycle (Còn {chickenCoop.cyclesRemaining}c)
                        </span>
                      </div>
                      <progress
                        className="progress progress-info w-full h-2"
                        value={COOP_BUILD_CYCLES - chickenCoop.cyclesRemaining}
                        max={COOP_BUILD_CYCLES}
                      />
                    </div>
                  )}

                  {chickenCoop.status === 'ready' && (() => {
                    const slots = getCoopSlots(chickenCoop);
                    const nextSlotPrice = computeExpandCoopSlotPrice(slots.length);
                    const eggsInStock = state.inventory.chicken_egg_stock ?? 0;
                    const chicksInStock = state.inventory.chicken_chicks ?? 0;
                    const incubator = chickenCoop.incubator;
                    return (
                      <div className="space-y-3">
                        <div className="rounded-sm border border-success/40 bg-base-100 p-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5 text-[11px]">
                            <div className="font-semibold text-success">
                              Chuồng gà đang hoạt động · Độ sạch: {chickenCoop.cleanlinessPct}%
                            </div>
                            <div className="font-mono text-[10px] opacity-80">
                              Kho trứng ấp: {eggsInStock} quả · Gà con đã nở: {chicksInStock} con
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {chickenCoop.needsBedding && (
                              <button
                                type="button"
                                disabled={isVisiting}
                                onClick={() => setState((prev) => cleanChickenCoopBedding(prev))}
                                className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm text-[10px]"
                              >
                                Thay trấu ({(state.inventory.mat_rice_husk ?? 0) >= 1 ? 'Dùng 1 m³ trấu' : '300,000 đ'})
                              </button>
                            )}
                            {slots.length < MAX_COOP_SLOTS && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < nextSlotPrice}
                                onClick={() => setState((prev) => expandChickenCoopSlot(prev))}
                                className="btn btn-xs btn-outline btn-info h-6 min-h-0 rounded-sm text-[10px]"
                              >
                                + Mở ô #{slots.length + 1} · {formatVnd(nextSlotPrice)}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Incubator Box */}
                        <div className="rounded-sm border border-warning/40 bg-warning/5 p-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] space-y-0.5">
                            <div className="font-semibold text-warning">Lò ấp nở Gà con giống</div>
                            <div className="text-[10px] opacity-80">
                              {incubator?.active
                                ? `Đang ấp ${incubator.eggsUsed} trứng · Còn ${incubator.cyclesRemaining}/${incubator.totalCycles} cycle (~85% nở thành gà con)`
                                : `Đưa ${COOP_INCUBATE_EGGS} trứng vào ấp (${COOP_INCUBATE_CYCLES} cycle, phí sưởi ${formatVnd(COOP_INCUBATE_COST)}) → Gà con miễn phí thả chuồng!`}
                            </div>
                          </div>
                          {!incubator?.active && (
                            <button
                              type="button"
                              disabled={
                                isVisiting ||
                                eggsInStock < COOP_INCUBATE_EGGS ||
                                state.balanceVnd < COOP_INCUBATE_COST
                              }
                              onClick={() => setState((prev) => startChickenIncubation(prev))}
                              className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm text-[10px]"
                            >
                              Ấp {COOP_INCUBATE_EGGS} trứng · {formatVnd(COOP_INCUBATE_COST)}
                            </button>
                          )}
                        </div>

                        {/* Coop Slots Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {slots.map((slot) => {
                            const spec = slot.flockType ? CHICKEN_SPECIES[slot.flockType] : null;
                            const meatReady =
                              slot.flockType === 'broiler_chicken' &&
                              spec !== null &&
                              slot.stage >= spec.harvestCycles;
                            return (
                              <div
                                key={slot.id}
                                className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1.5 text-[11px]"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-mono font-semibold">Ô gà #{slot.index}</span>
                                  {spec ? (
                                    <span
                                      className={`badge badge-xs font-mono ${
                                        meatReady
                                          ? 'badge-success'
                                          : slot.fedThisCycle
                                            ? 'badge-info'
                                            : 'badge-warning'
                                      }`}
                                    >
                                      {meatReady
                                        ? 'Xuất chuồng'
                                        : slot.fedThisCycle
                                          ? 'Đã ăn'
                                          : `Đói (${slot.hungryCycles}/3c)`}
                                    </span>
                                  ) : (
                                    <span className="badge badge-xs badge-ghost">Trống</span>
                                  )}
                                </div>

                                {spec ? (
                                  <>
                                    <div className="font-semibold text-warning truncate">{spec.name}</div>
                                    <div className="font-mono text-[10px] opacity-80">
                                      Đàn: {slot.birdCount} con · {slot.stage}/{spec.harvestCycles}c
                                      {slot.flockType === 'layer_hen'
                                        ? ` · Đẻ ${slot.batchesDone}/${spec.maxBatches} lứa`
                                        : ''}
                                    </div>
                                    <div className="flex gap-1 pt-0.5">
                                      {!slot.fedThisCycle && !meatReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting || state.balanceVnd < spec.feedCostPerCycle}
                                          onClick={() => setState((prev) => feedChickenSlot(prev, slot.id))}
                                          className="btn btn-xs btn-info flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Cho ăn · {formatVnd(spec.feedCostPerCycle)}
                                        </button>
                                      )}
                                      {meatReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting}
                                          onClick={() => setState((prev) => harvestChickenSlot(prev, slot.id))}
                                          className="btn btn-xs btn-success flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Xuất chuồng
                                        </button>
                                      )}
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex gap-1 pt-1">
                                    {(['layer_hen', 'broiler_chicken'] as ChickenFlockType[]).map((ft) => {
                                      const fSpec = CHICKEN_SPECIES[ft];
                                      const useChicks = chicksInStock >= fSpec.birdCount;
                                      return (
                                        <button
                                          key={ft}
                                          type="button"
                                          disabled={
                                            isVisiting || (!useChicks && state.balanceVnd < fSpec.stockPrice)
                                          }
                                          onClick={() => setState((prev) => stockChickenSlot(prev, slot.id, ft))}
                                          className="btn btn-xs btn-outline btn-primary flex-1 h-6 min-h-0 rounded-sm text-[9px]"
                                        >
                                          {ft === 'layer_hen' ? 'Gà đẻ' : 'Gà thịt'} (
                                          {useChicks ? 'Gà ấp' : formatVnd(fSpec.stockPrice)})
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : zoneTab === 'pond' ? (
                <div className="rounded-sm border border-base-300 bg-base-200/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-2">
                    <div className="flex items-center gap-2">
                      <Droplets className="h-4 w-4 text-info" />
                      <div>
                        <div className="font-semibold text-xs">Khu vực Hồ Cá</div>
                        <div className="text-[10px] opacity-70">
                          Quy trình: Mở xây hồ (20 cycle) → Xử lí hồ → Bơm nước (5 cycle) → Bảo dưỡng nước mỗi mùa.
                        </div>
                      </div>
                    </div>
                    <span
                      className={`badge badge-sm font-mono ${
                        fishPond.status === 'ready'
                          ? fishPond.needsSeasonTreatment
                            ? 'badge-warning'
                            : 'badge-success'
                          : 'badge-info badge-outline'
                      }`}
                    >
                      {fishPond.status === 'locked' && 'Chưa mở khóa'}
                      {fishPond.status === 'building' && `Đang xây (${fishPond.cyclesRemaining}/${FISH_POND_BUILD_CYCLES} cycle)`}
                      {fishPond.status === 'needs_treatment' && 'Chờ xử lí hồ'}
                      {fishPond.status === 'needs_water' && 'Chờ bơm nước'}
                      {fishPond.status === 'pumping' && `Đang bơm (${fishPond.cyclesRemaining}/${FISH_POND_PUMP_CYCLES} cycle)`}
                      {fishPond.status === 'ready' && (fishPond.needsSeasonTreatment ? 'Cần xử lý nước mùa mới' : 'Hoạt động tốt')}
                    </span>
                  </div>

                  {/* 4-Step Pipeline Overview */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[10px] font-mono">
                    {[
                      {
                        step: '1. Mở & Xây hồ',
                        sub: `${formatVnd(SHOP_PRICES.fishPondUnlock)} · ${FISH_POND_BUILD_CYCLES} cycle`,
                        done: fishPond.status !== 'locked' && fishPond.status !== 'building',
                        active: fishPond.status === 'locked' || fishPond.status === 'building',
                      },
                      {
                        step: '2. Xử lí hồ mới',
                        sub: formatVnd(SHOP_PRICES.fishPondTreatment),
                        done:
                          fishPond.status === 'needs_water' ||
                          fishPond.status === 'pumping' ||
                          fishPond.status === 'ready',
                        active: fishPond.status === 'needs_treatment',
                      },
                      {
                        step: '3. Bơm nước hồ',
                        sub: `${formatVnd(SHOP_PRICES.fishPondPump)} · ${FISH_POND_PUMP_CYCLES} cycle`,
                        done: fishPond.status === 'ready',
                        active: fishPond.status === 'needs_water' || fishPond.status === 'pumping',
                      },
                      {
                        step: '4. Xử lý mỗi mùa',
                        sub: `${formatVnd(SHOP_PRICES.fishPondSeasonMaintenance)} / mùa`,
                        done: fishPond.status === 'ready' && !fishPond.needsSeasonTreatment,
                        active: fishPond.status === 'ready' && fishPond.needsSeasonTreatment,
                      },
                    ].map((item) => (
                      <div
                        key={item.step}
                        className={`rounded-sm border p-2 ${
                          item.active
                            ? 'border-primary bg-primary/10'
                            : item.done
                              ? 'border-success/40 bg-success/10'
                              : 'border-base-300 bg-base-100 opacity-70'
                        }`}
                      >
                        <div className="font-semibold">{item.step}</div>
                        <div className="opacity-80">{item.sub}</div>
                      </div>
                    ))}
                  </div>

                  {/* Active Stage Controls */}
                  {fishPond.status === 'locked' && (
                    <div className="rounded-sm border border-base-300 bg-base-100 p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-semibold text-xs">Khởi công xây dựng Hồ cá</div>
                        <div className="text-[11px] opacity-75">
                          Phí mở &amp; xây: <strong>{formatVnd(SHOP_PRICES.fishPondUnlock)}</strong> (chờ {FISH_POND_BUILD_CYCLES} cycle). Sau đó cần xử lí hồ ({formatVnd(SHOP_PRICES.fishPondTreatment)}), bơm nước ({formatVnd(SHOP_PRICES.fishPondPump)}, {FISH_POND_PUMP_CYCLES} cycle) và bảo dưỡng đầu mỗi mùa ({formatVnd(SHOP_PRICES.fishPondSeasonMaintenance)}).
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isVisiting || state.balanceVnd < SHOP_PRICES.fishPondUnlock}
                        onClick={() => setState((prev) => startFishPondConstruction(prev))}
                        className="btn btn-xs btn-primary h-7 min-h-0 rounded-sm shrink-0"
                      >
                        Mở &amp; Xây Hồ cá · {formatVnd(SHOP_PRICES.fishPondUnlock)}
                      </button>
                    </div>
                  )}

                  {fishPond.status === 'building' && (
                    <div className="rounded-sm border border-info/40 bg-base-100 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>Đang thi công xây dựng Hồ cá...</span>
                        <span className="font-mono text-info">
                          {FISH_POND_BUILD_CYCLES - fishPond.cyclesRemaining}/{FISH_POND_BUILD_CYCLES} cycle (Còn {fishPond.cyclesRemaining} cycle)
                        </span>
                      </div>
                      <progress
                        className="progress progress-info w-full h-2"
                        value={FISH_POND_BUILD_CYCLES - fishPond.cyclesRemaining}
                        max={FISH_POND_BUILD_CYCLES}
                      />
                      <div className="text-[10px] opacity-75">
                        Sau khi xây xong sẽ chuyển sang bước xử lí hồ ({formatVnd(SHOP_PRICES.fishPondTreatment)}).
                      </div>
                    </div>
                  )}

                  {fishPond.status === 'needs_treatment' && (
                    <div className="rounded-sm border border-warning/50 bg-base-100 p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-semibold text-xs text-warning">Công trình Hồ cá đã xây xong!</div>
                        <div className="text-[11px] opacity-75">
                          Cần xử lí đáy hồ và khử khuẩn trước khi bơm nước vào. Chi phí: <strong>{formatVnd(SHOP_PRICES.fishPondTreatment)}</strong>.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isVisiting || state.balanceVnd < SHOP_PRICES.fishPondTreatment}
                        onClick={() => setState((prev) => treatNewFishPond(prev))}
                        className="btn btn-xs btn-warning h-7 min-h-0 rounded-sm shrink-0"
                      >
                        Xử lí hồ · {formatVnd(SHOP_PRICES.fishPondTreatment)}
                      </button>
                    </div>
                  )}

                  {fishPond.status === 'needs_water' && (
                    <div className="rounded-sm border border-info/50 bg-base-100 p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-semibold text-xs text-info">Hồ đã xử lí xong — Sẵn sàng bơm nước!</div>
                        <div className="text-[11px] opacity-75">
                          Bơm nước đầy hồ mất <strong>{FISH_POND_PUMP_CYCLES} cycle</strong>. Phí bơm nước: <strong>{formatVnd(SHOP_PRICES.fishPondPump)}</strong>.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isVisiting || state.balanceVnd < SHOP_PRICES.fishPondPump}
                        onClick={() => setState((prev) => startFishPondPumping(prev))}
                        className="btn btn-xs btn-info h-7 min-h-0 rounded-sm shrink-0"
                      >
                        Bơm nước ({FISH_POND_PUMP_CYCLES} cycle) · {formatVnd(SHOP_PRICES.fishPondPump)}
                      </button>
                    </div>
                  )}

                  {fishPond.status === 'pumping' && (
                    <div className="rounded-sm border border-info/40 bg-base-100 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>Đang bơm nước vào Hồ cá...</span>
                        <span className="font-mono text-info">
                          {FISH_POND_PUMP_CYCLES - fishPond.cyclesRemaining}/{FISH_POND_PUMP_CYCLES} cycle (Còn {fishPond.cyclesRemaining} cycle)
                        </span>
                      </div>
                      <progress
                        className="progress progress-primary w-full h-2"
                        value={FISH_POND_PUMP_CYCLES - fishPond.cyclesRemaining}
                        max={FISH_POND_PUMP_CYCLES}
                      />
                      <div className="text-[10px] opacity-75">
                        Khi đủ {FISH_POND_PUMP_CYCLES} cycle, hồ sẽ đầy nước sạch 100% và đi vào hoạt động.
                      </div>
                    </div>
                  )}

                  {fishPond.status === 'ready' && (
                    <div className="rounded-sm border border-success/40 bg-base-100 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-xs text-success">Hồ cá đang hoạt động</div>
                          <div className="text-[11px] opacity-75">
                            Mùa hiện tại: <strong>{state.season === 'rainy' ? 'Mùa Mưa' : 'Mùa Khô'}</strong> · Bảo dưỡng định kỳ: {formatVnd(SHOP_PRICES.fishPondSeasonMaintenance)}/mùa.
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-info">
                          Chất lượng nước: {fishPond.waterQualityPct}%
                        </span>
                      </div>
                      <progress
                        className={`progress w-full h-2 ${fishPond.waterQualityPct < 80 ? 'progress-warning' : 'progress-success'}`}
                        value={fishPond.waterQualityPct}
                        max={100}
                      />
                      {fishPond.needsSeasonTreatment ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-warning/50 bg-warning/10 px-2.5 py-2">
                          <span className="text-[11px] text-warning font-semibold">
                            Đã sang mùa mới! Cần xử lý nước để phục hồi chất lượng nước lên 100%.
                          </span>
                          <button
                            type="button"
                            disabled={isVisiting || state.balanceVnd < SHOP_PRICES.fishPondSeasonMaintenance}
                            onClick={() => setState((prev) => treatFishPondSeasonWater(prev))}
                            className="btn btn-xs btn-warning h-7 min-h-0 rounded-sm shrink-0"
                          >
                            Xử lý nước mùa mới · {formatVnd(SHOP_PRICES.fishPondSeasonMaintenance)}
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] text-success">
                          Nước hồ đã được xử lý sạch cho mùa này. Sang mùa kế tiếp mới cần xử lý lại ({formatVnd(SHOP_PRICES.fishPondSeasonMaintenance)}).
                        </div>
                      )}

                      {/* Fish Pond Cages & Expansion */}
                      {(() => {
                        const cages = getFishPondCages(fishPond);
                        const nextCagePrice = computeExpandFishCagePrice(cages.length);
                        const chosenFish = FISH_SPECIES[selectedFishSpecies] ?? FISH_SPECIES.tilapia;
                        return (
                          <div className="border-t border-base-300 pt-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-semibold">
                                Lồng nuôi cá ({cages.length}/{MAX_FISH_CAGES} lồng)
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <select
                                  value={selectedFishSpecies}
                                  onChange={(e) => setSelectedFishSpecies(e.target.value)}
                                  className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-200 text-[10px]"
                                >
                                  {Object.values(FISH_SPECIES).map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.name} · Giống {formatVnd(f.fryPrice)} · Ăn {formatVnd(f.feedCostPerCycle)}/c · {f.harvestCycles}c
                                    </option>
                                  ))}
                                </select>
                                {cages.length < MAX_FISH_CAGES && (
                                  <button
                                    type="button"
                                    disabled={isVisiting || state.balanceVnd < nextCagePrice}
                                    onClick={() => setState((prev) => expandFishPondCage(prev))}
                                    className="btn btn-xs btn-outline btn-info h-6 min-h-0 rounded-sm text-[10px]"
                                  >
                                    + Mở lồng #{cages.length + 1} · {formatVnd(nextCagePrice)}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {cages.map((cage) => {
                                const spec = cage.speciesId ? FISH_SPECIES[cage.speciesId] : null;
                                const isMature = Boolean(spec && cage.stage >= spec.harvestCycles);
                                const estKg = spec
                                  ? Math.round(
                                      cage.stockCount *
                                        spec.kgPerFish *
                                        (fishPond.waterQualityPct >= 80
                                          ? 1
                                          : fishPond.waterQualityPct >= 50
                                            ? 0.85
                                            : 0.7) *
                                        10,
                                    ) / 10
                                  : 0;
                                return (
                                  <div
                                    key={cage.id}
                                    className="rounded-sm border border-base-300 bg-base-200/50 p-2 space-y-1.5 text-[11px]"
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-mono font-semibold text-[11px]">
                                        Lồng #{cage.index}
                                      </span>
                                      {spec ? (
                                        <span
                                          className={`badge badge-xs font-mono ${
                                            isMature
                                              ? 'badge-success'
                                              : cage.fedThisCycle
                                                ? 'badge-info'
                                                : 'badge-warning'
                                          }`}
                                        >
                                          {isMature
                                            ? 'Thu hoạch'
                                            : cage.fedThisCycle
                                              ? 'Đã ăn'
                                              : `Đói (${cage.hungryCycles}/3c)`}
                                        </span>
                                      ) : (
                                        <span className="badge badge-xs badge-ghost">Trống</span>
                                      )}
                                    </div>

                                    {spec ? (
                                      <>
                                        <div className="font-semibold text-info truncate">{spec.name}</div>
                                        <div className="font-mono text-[10px] opacity-80">
                                          Đàn: {cage.stockCount} con · {cage.stage}/{spec.harvestCycles}c · ~{estKg} kg
                                        </div>
                                        <div className="flex gap-1 pt-0.5">
                                          {!cage.fedThisCycle && !isMature && (
                                            <button
                                              type="button"
                                              disabled={isVisiting || state.balanceVnd < spec.feedCostPerCycle}
                                              onClick={() => setState((prev) => feedFishCage(prev, cage.id))}
                                              className="btn btn-xs btn-info flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                            >
                                              Cho ăn · {formatVnd(spec.feedCostPerCycle)}
                                            </button>
                                          )}
                                          {isMature && (
                                            <button
                                              type="button"
                                              disabled={isVisiting}
                                              onClick={() => setState((prev) => harvestFishCage(prev, cage.id))}
                                              className="btn btn-xs btn-success flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                            >
                                              Thu hoạch (~{formatVnd(Math.round(estKg * spec.basePricePerKg * (marketMultipliers[spec.id] ?? 1)))})
                                            </button>
                                          )}
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <div className="text-[10px] opacity-70">
                                          Thả {chosenFish.fryCount} con {chosenFish.name} ({formatVnd(chosenFish.fryPrice)})
                                        </div>
                                        <button
                                          type="button"
                                          disabled={isVisiting || state.balanceVnd < chosenFish.fryPrice}
                                          onClick={() =>
                                            setState((prev) => stockFishCage(prev, cage.id, chosenFish.id))
                                          }
                                          className="btn btn-xs btn-primary w-full h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Thả giống {chosenFish.name}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {zonePlots.map((plot) => {
                    const spec = plot.cropId ? crops[plot.cropId] : null;
                    const isSelected = plot.id === selectedPlotId;
                    return (
                      <button
                        key={plot.id}
                        type="button"
                        onClick={() => {
                          setSelectedPlotId(plot.id);
                          const firstCrop = Object.values(crops).find((c) => c.zone === plot.zone);
                          if (firstCrop) setSelectedCropToPlant(firstCrop.id);
                        }}
                        className={`flex flex-col justify-between rounded-sm border p-2 text-left min-h-24 transition-colors ${
                          isSelected
                            ? 'border-primary bg-primary/10'
                            : 'border-base-300 bg-base-200/40 hover:bg-base-200'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono opacity-85">
                          <span>#{plot.index}</span>
                          <div className="flex items-center gap-0.5">
                            {plot.attachments.length > 0 ? (
                              plot.attachments.map((att) => <AttachmentIcon key={att} kind={att} />)
                            ) : (
                              <span className="opacity-65">{plot.tilled ? 'Cuốc' : 'Trống'}</span>
                            )}
                          </div>
                        </div>
                        {spec ? (
                          (() => {
                            const plantCount = getPlotPlantCount(spec, plot);
                            const estKg = estimateHarvestWeightKg(spec, plot);
                            const estSeeds = estimateSeedHarvestCount(spec, plot);
                            const yieldSummary = `${plantCount.toLocaleString()} cây · Thu bán ~${estKg.toLocaleString()}kg${
                              estSeeds > 0 ? ` · Thu hạt ~${estSeeds.toLocaleString()} hạt` : ''
                            }`;
                            return (
                              <div className="my-1 space-y-0.5" title={yieldSummary}>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <CropIcon
                                    cropId={spec.id}
                                    iconSvg={spec.iconSvg}
                                    iconUrl={spec.iconUrl}
                                    zone={spec.zone}
                                    size="sm"
                                    title={spec.name}
                                  />
                                  <span className="font-semibold text-[11px] text-success truncate">{spec.name}</span>
                                </div>
                                <div className="font-mono text-[10px] opacity-80">
                                  Stg {plot.stage}/{spec.isPerennial ? 100 : spec.harvestCycles} ·{' '}
                                  {spec.isPerennial
                                    ? `1 cây (${plot.hasFruit ? `${plot.fruitCount || 12} quả` : '0 quả'})`
                                    : `${plantCount.toLocaleString()} cây`}
                                </div>
                                <div className="font-mono text-[9.5px] text-primary/90 truncate">
                                  ~{estKg.toLocaleString()}kg{estSeeds > 0 ? ` · ${estSeeds.toLocaleString()} hạt` : ''}
                                </div>
                              </div>
                            );
                          })()
                        ) : (
                          <div className="my-1 text-[10px] opacity-50">Đất trống</div>
                        )}
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className={plot.dryCycles >= 1 ? 'text-error' : 'text-info'}>
                            {plot.wateredThisCycle ? 'Ẩm' : `Khô ${plot.dryCycles}`}
                          </span>
                          <div className="flex items-center gap-1">
                            {plot.zone === 'perennial' && plot.cropId && state.hasBirds && (
                              <span
                                title="Chim đang đậu trên cây lâu năm (ăn bớt sâu)"
                                className="inline-flex items-center gap-0.5 rounded-sm border border-success/40 bg-success/15 px-1 py-0.5 text-[9px] text-success"
                              >
                                <Bird className="h-3 w-3" />
                                <span>Chim</span>
                              </span>
                            )}
                            {plot.hasPest && <Bug className="h-3 w-3 text-error" />}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {subTab === 'town' && (() => {
            const seedCrops = Object.values(crops).filter((c) => !c.isPerennial);
            const perennialCrops = Object.values(crops).filter((c) => c.isPerennial);
            const normalizedSearch = townSearch.trim().toLowerCase();
            const filteredSeedCrops = seedCrops.filter((c) => {
              if (townZoneFilter === 'annual' && c.zone !== 'annual') return false;
              if (townZoneFilter === 'wetland' && c.zone !== 'wetland') return false;
              if (townZoneFilter === 'trellis' && !c.needsTrellis) return false;
              if (normalizedSearch && !c.name.toLowerCase().includes(normalizedSearch) && !c.id.toLowerCase().includes(normalizedSearch)) {
                return false;
              }
              return true;
            });

            const supplySections: Array<{
              title: string;
              subtitle: string;
              items: Array<{ key: string; name: string; desc: string; price: number }>;
            }> = [
              {
                title: 'Phân bón & Chăm sóc cây',
                subtitle: 'Vật tư tiêu hao giúp cải tạo đất, tăng tốc mọc, giữ mật độ gieo và diệt sâu bệnh.',
                items: [
                  { key: 'baseFertilizer', name: 'Phân bón lót', desc: 'Tăng +0.10x độ phì đất trước khi gieo hạt.', price: SHOP_PRICES.baseFertilizer },
                  { key: 'topFertilizer', name: 'Phân bón thúc', desc: 'Tăng +15% tốc độ sinh trưởng mỗi cycle.', price: SHOP_PRICES.topFertilizer },
                  { key: 'nurseryTray', name: 'Rổ ươm', desc: 'Giữ tỷ lệ nảy mầm ~98% thay vì ~65% gieo thẳng.', price: SHOP_PRICES.nurseryTray },
                  { key: 'pesticide', name: 'Thuốc trừ sâu', desc: 'Dự trữ trong kho để xử lý nhanh khi plot có sâu.', price: SHOP_PRICES.pesticide },
                ],
              },
              {
                title: 'Máy móc & Phụ kiện Plot',
                subtitle: 'Gắn trực tiếp lên từng ô đất và được giữ lại vĩnh viễn sau khi thu hoạch.',
                items: [
                  { key: 'net', name: 'Lưới che côn trùng', desc: '+10% tốc độ mọc, chống 100% sâu & dịch châu chấu.', price: SHOP_PRICES.net },
                  { key: 'trellis', name: 'Giàn leo', desc: 'Bắt buộc cho cây leo giàn (Đậu que, Cà chua, Dưa leo, Khổ qua).', price: SHOP_PRICES.trellis },
                  { key: 'sprinkler', name: 'Máy tưới tự động', desc: 'Tự động tưới nước mỗi cycle khi còn nước sạch hoặc có giếng.', price: SHOP_PRICES.sprinkler },
                ],
              },
              {
                title: 'Dụng cụ Khám phá (Thế giới)',
                subtitle: 'Trang bị dùng để câu cá, đặt bẫy cua/cá và thả lưới tại Hồ thuỷ lợi & Bờ sông.',
                items: [
                  { key: 'fishing_rod', name: 'Cần câu', desc: 'Mua 1 lần, dùng vĩnh viễn để câu cá tại Hồ thuỷ lợi & Bờ sông.', price: WORLD_TOOL_PRICES.fishing_rod },
                  { key: 'crab_trap', name: 'Bẫy cua', desc: 'Đặt tại Hồ thuỷ lợi (tối đa 3 bẫy), chờ 2 cycle thu cua đồng & ốc.', price: WORLD_TOOL_PRICES.crab_trap },
                  { key: 'fish_trap', name: 'Bẫy cá (Lờ cá)', desc: 'Đặt tại Hồ thuỷ lợi (tối đa 3 bẫy), chờ 3 cycle thu cá đồng.', price: WORLD_TOOL_PRICES.fish_trap },
                  { key: 'fishing_net', name: 'Lưới đánh cá', desc: 'Thả tại Hồ thuỷ lợi (tối đa 1 tấm), chờ 4 cycle, sản lượng lớn.', price: WORLD_TOOL_PRICES.fishing_net },
                ],
              },
            ];

            const annualExpandPrice = computeExpandPlotPrice(state.unlockedAnnualPlots, 'annual');
            const perennialExpandPrice = computeExpandPlotPrice(perennialPlotCount, 'perennial');
            const wetlandExpandPrice = computeExpandPlotPrice(wetlandPlotCount, 'wetland');

            return (
              <div className="space-y-3">
                {/* Town Header & Category Navigation */}
                <div className="rounded-sm border border-base-300 bg-base-200/60 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="h-4 w-4 text-primary" />
                      <div>
                        <div className="font-semibold text-sm">Thị Trấn Nông Nghiệp AveroVerse</div>
                        <div className="text-[10px] opacity-70">
                          {isVisiting
                            ? 'Đang xem vườn hàng xóm (chỉ đọc — hãy quay về vườn của bạn để mua sắm).'
                            : 'Mua hạt giống, cây lâu năm, vật tư chăm sóc và mở rộng hạ tầng nông trại.'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                      <span className="badge badge-sm badge-neutral text-warning font-bold">
                        Vốn: {formatVnd(state.balanceVnd)}
                      </span>
                      <span className="badge badge-sm badge-ghost border border-base-300 gap-1">
                        <Droplets className="h-3 w-3 text-info" />
                        {state.waterSource === 'well' ? 'Giếng ∞' : `Nước ${state.waterLevel}/${state.maxWater}`}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1 border-t border-base-300 pt-2">
                    {(
                      [
                        { id: 'seeds', label: `Hạt giống (${seedCrops.length})` },
                        { id: 'nursery', label: `Vườn ươm lâu năm (${perennialCrops.length})` },
                        { id: 'supplies', label: 'Vật tư & Máy móc (11)' },
                        { id: 'upgrades', label: 'Hạ tầng & Mở rộng (5)' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTownTab(t.id)}
                        className={`btn btn-xs h-7 min-h-0 rounded-sm ${
                          townTab === t.id ? 'btn-primary' : 'btn-ghost border border-base-300 bg-base-100'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tab 1: Seeds Catalog */}
                {townTab === 'seeds' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/40 px-2.5 py-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { id: 'all', label: 'Tất cả' },
                            { id: 'annual', label: 'Vườn chính' },
                            { id: 'wetland', label: 'Bãi ngập nước' },
                            { id: 'trellis', label: 'Cần giàn leo' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setTownZoneFilter(f.id)}
                            className={`btn btn-xs h-6 min-h-0 rounded-sm ${
                              townZoneFilter === f.id ? 'btn-secondary' : 'btn-ghost border border-base-300 bg-base-100'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={townSearch}
                        onChange={(e) => setTownSearch(e.target.value)}
                        placeholder="Tìm tên cây..."
                        className="input input-xs h-6 w-44 rounded-sm border-base-300 bg-base-100 text-[11px]"
                      />
                    </div>

                    {filteredSeedCrops.length === 0 ? (
                      <div className="rounded-sm border border-base-300 bg-base-200/40 p-6 text-center space-y-2">
                        <div className="text-xs opacity-70">Không tìm thấy giống cây phù hợp bộ lọc.</div>
                        <button
                          type="button"
                          onClick={() => {
                            setTownZoneFilter('all');
                            setTownSearch('');
                          }}
                          className="btn btn-xs btn-outline rounded-sm"
                        >
                          Xóa bộ lọc
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                        {filteredSeedCrops.map((c) => {
                          const owned = state.inventory[`seed_${c.id}`] ?? 0;
                          const cap = computePlotPlantCapacity(c.spacingCm);
                          const seedsPerPlant = getSeedsPerPlant(c);
                          return (
                            <div
                              key={c.id}
                              className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-2.5 gap-2"
                            >
                              <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-start gap-2 min-w-0">
                                    <CropIcon
                                      cropId={c.id}
                                      iconSvg={c.iconSvg}
                                      iconUrl={c.iconUrl}
                                      zone={c.zone}
                                      size="md"
                                      title={c.name}
                                    />
                                    <div className="space-y-0.5 min-w-0">
                                      <div className="font-semibold text-xs truncate">{c.name}</div>
                                      <div className="flex flex-wrap gap-1">
                                        <span className="badge badge-xs badge-ghost border border-base-300 text-[9px]">
                                          {c.zone === 'wetland' ? 'Ngập nước' : 'Vườn chính'}
                                        </span>
                                        {c.needsTrellis && (
                                          <span className="badge badge-xs badge-warning badge-outline text-[9px]">
                                            Cần giàn leo
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="badge badge-xs badge-info badge-outline font-mono text-[10px] shrink-0">
                                    Kho: {owned.toLocaleString()} hạt
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 rounded-sm bg-base-200/60 px-2 py-1.5 font-mono text-[10px]">
                                  <div>
                                    Giá bán: <span className="text-success font-semibold">{formatVnd(c.basePricePerKg)}</span>/kg
                                  </div>
                                  <div>
                                    Mật độ: {cap.toLocaleString()} cây ({c.spacingCm}cm)
                                  </div>
                                  <div>1 Gói: {c.packetSize.toLocaleString()} hạt</div>
                                  <div>
                                    Thu hạt: {seedsPerPlant > 0 ? `~${seedsPerPlant.toLocaleString()}/cây` : 'Không'}
                                  </div>
                                </div>

                                <div
                                  className="font-mono text-[10px] text-primary/90 truncate"
                                  title={formatCropHarvestStages(c)}
                                >
                                  {formatCropHarvestStages(c)}
                                </div>
                              </div>

                              <div className="flex gap-1.5 pt-1.5 border-t border-base-300/70">
                                <button
                                  type="button"
                                  disabled={isVisiting || state.balanceVnd < c.packetPrice}
                                  onClick={() =>
                                    buyItem(`seed_${c.id}`, c.packetPrice, `Gói ${c.name} (${c.packetSize} hạt)`, c.packetSize)
                                  }
                                  className="btn btn-xs btn-primary flex-1 h-7 min-h-0 rounded-sm text-[10px]"
                                >
                                  1 Gói · {formatVnd(c.packetPrice)}
                                </button>
                                <button
                                  type="button"
                                  disabled={isVisiting || state.balanceVnd < c.largePacketPrice}
                                  onClick={() =>
                                    buyItem(
                                      `seed_${c.id}`,
                                      c.largePacketPrice,
                                      `Gói lớn ${c.name} (${c.packetSize * 5} hạt)`,
                                      c.packetSize * 5,
                                    )
                                  }
                                  className="btn btn-xs btn-outline flex-1 h-7 min-h-0 rounded-sm text-[10px]"
                                >
                                  Gói x5 · {formatVnd(c.largePacketPrice)}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 2: Perennial Nursery */}
                {townTab === 'nursery' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 rounded-sm border border-success/40 bg-success/10 px-3 py-2 text-[11px]">
                      <Bird className="h-4 w-4 text-success shrink-0" />
                      <span>
                        Cây ăn quả trồng trên <strong>Bãi lâu năm (200m²)</strong>: có quả sẵn ngay khi trồng, không bị trừ 10% giá khi sâu cắn và thu hút chim tự nhiên giúp ăn sâu.
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {perennialCrops.map((c) => {
                        const owned = state.inventory[`seed_${c.id}`] ?? 0;
                        return (
                          <div
                            key={c.id}
                            className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-3 gap-2"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <CropIcon
                                    cropId={c.id}
                                    iconSvg={c.iconSvg}
                                    iconUrl={c.iconUrl}
                                    zone={c.zone}
                                    size="md"
                                    title={c.name}
                                  />
                                  <span className="font-semibold text-xs truncate">{c.name}</span>
                                </div>
                                <span className="badge badge-xs badge-success badge-outline font-mono text-[10px]">
                                  Kho: {owned.toLocaleString()} cây
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 rounded-sm bg-base-200/60 px-2 py-1.5 font-mono text-[10px]">
                                <div>
                                  Giá bán: <span className="text-success font-semibold">{formatVnd(c.basePricePerKg)}</span>/kg
                                </div>
                                <div>Sản lượng gốc: ~{c.kgPerPlant} kg/vụ</div>
                              </div>

                              <div className="font-mono text-[10px] text-primary/90">
                                {formatCropHarvestStages(c)}
                              </div>
                            </div>

                            <div className="pt-1.5 border-t border-base-300/70">
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < c.packetPrice}
                                onClick={() => buyItem(`seed_${c.id}`, c.packetPrice, c.name, 1)}
                                className="btn btn-xs btn-success w-full h-7 min-h-0 rounded-sm text-[11px]"
                              >
                                Mua 1 cây giống · {formatVnd(c.packetPrice)}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Tab 3: Supplies & Plot Equipment */}
                {townTab === 'supplies' && (
                  <div className="space-y-3">
                    {supplySections.map((sec) => (
                      <div key={sec.title} className="rounded-sm border border-base-300 bg-base-200/40 p-3 space-y-2.5">
                        <div className="border-b border-base-300 pb-1.5">
                          <div className="font-semibold text-xs">{sec.title}</div>
                          <div className="text-[10px] opacity-70">{sec.subtitle}</div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {sec.items.map((item) => {
                            const owned = state.inventory[item.key] ?? 0;
                            return (
                              <div
                                key={item.key}
                                className="flex items-center justify-between gap-3 rounded-sm border border-base-300 bg-base-100 p-2.5"
                              >
                                <div className="space-y-0.5 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-xs">{item.name}</span>
                                    <span className="badge badge-xs badge-ghost border border-base-300 font-mono text-[10px]">
                                      Kho: {owned.toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="text-[10px] opacity-75">{item.desc}</div>
                                </div>
                                <button
                                  type="button"
                                  disabled={isVisiting || state.balanceVnd < item.price}
                                  onClick={() => buyItem(item.key, item.price, item.name)}
                                  className="btn btn-xs btn-primary h-7 min-h-0 rounded-sm shrink-0 font-mono text-[10px]"
                                >
                                  Mua · {formatVnd(item.price)}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Tab 4: Infrastructure & Land Expansion */}
                {townTab === 'upgrades' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {/* Underground Well */}
                    <div className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-3 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs">Giếng nước ngầm (Nước ∞)</span>
                          <span className={`badge badge-xs font-mono ${state.waterSource === 'well' ? 'badge-success' : 'badge-info badge-outline'}`}>
                            {state.waterSource === 'well' ? 'Đã sở hữu' : formatVnd(SHOP_PRICES.digWell)}
                          </span>
                        </div>
                        <div className="text-[10px] opacity-75">
                          Cung cấp nguồn nước vô hạn miễn phí cho bình tưới tay và mọi máy phun nước tự động.
                        </div>
                      </div>
                      <div className="flex gap-1.5 pt-1.5 border-t border-base-300/70">
                        {state.waterSource === 'clean' ? (
                          <>
                            <button
                              type="button"
                              disabled={isVisiting || state.balanceVnd < SHOP_PRICES.digWell}
                              onClick={() => {
                                if (isVisiting || state.balanceVnd < SHOP_PRICES.digWell) return;
                                setState((prev) => ({
                                  ...prev,
                                  balanceVnd: prev.balanceVnd - SHOP_PRICES.digWell,
                                  waterSource: 'well',
                                  waterLevel: prev.maxWater,
                                  logs: [`Đã đào giếng thành công (-${formatVnd(SHOP_PRICES.digWell)})!`, ...prev.logs].slice(0, 30),
                                }));
                              }}
                              className="btn btn-xs btn-info flex-1 h-7 min-h-0 rounded-sm text-[10px]"
                            >
                              Đào giếng · {formatVnd(SHOP_PRICES.digWell)}
                            </button>
                            <button
                              type="button"
                              disabled={isVisiting || state.balanceVnd < SHOP_PRICES.cleanWaterRefill}
                              onClick={handleRefillWater}
                              className="btn btn-xs btn-outline h-7 min-h-0 rounded-sm text-[10px]"
                            >
                              Nạp nước sạch · {formatVnd(SHOP_PRICES.cleanWaterRefill)}
                            </button>
                          </>
                        ) : (
                          <div className="text-[11px] text-success font-semibold">
                            Đang dùng nước giếng vô hạn miễn phí.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Annual Plot Expansion */}
                    <div className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-3 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs">Mở rộng Vườn chính (2x5m)</span>
                          <span className="badge badge-xs badge-ghost border border-base-300 font-mono">
                            {state.unlockedAnnualPlots}/{MAX_ANNUAL_PLOTS} plots
                          </span>
                        </div>
                        <div className="text-[10px] opacity-75">
                          Mở thêm ô trồng cây ngắn ngày. Giá khởi điểm 450,000 đ, ô sau gấp đôi ô trước.
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-base-300/70">
                        {state.unlockedAnnualPlots < MAX_ANNUAL_PLOTS ? (
                          <button
                            type="button"
                            disabled={isVisiting || state.balanceVnd < annualExpandPrice}
                            onClick={() => {
                              if (isVisiting || state.balanceVnd < annualExpandPrice) return;
                              const nextIdx = state.unlockedAnnualPlots + 1;
                              setState((prev) => ({
                                ...prev,
                                balanceVnd: prev.balanceVnd - annualExpandPrice,
                                unlockedAnnualPlots: nextIdx,
                                plots: [...prev.plots, createEmptyPlot('annual', nextIdx)],
                                logs: [`Đã mở rộng thêm Plot #${nextIdx} (-${formatVnd(annualExpandPrice)}).`, ...prev.logs].slice(0, 30),
                              }));
                            }}
                            className="btn btn-xs btn-primary w-full h-7 min-h-0 rounded-sm text-[10px]"
                          >
                            + Mở Plot #{state.unlockedAnnualPlots + 1} · {formatVnd(annualExpandPrice)}
                          </button>
                        ) : (
                          <div className="text-[11px] text-success font-semibold">Đã mở tối đa {MAX_ANNUAL_PLOTS} plots.</div>
                        )}
                      </div>
                    </div>

                    {/* Perennial Plot Expansion */}
                    <div className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-3 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs">Mở rộng Bãi lâu năm (200m²)</span>
                          <span className="badge badge-xs badge-ghost border border-base-300 font-mono">
                            {perennialPlotCount}/{MAX_PERENNIAL_PLOTS} plots
                          </span>
                        </div>
                        <div className="text-[10px] opacity-75">
                          Mở thêm ô đất trồng cây ăn quả lâu năm. Giá khởi điểm 450,000 đ, ô sau gấp đôi ô trước.
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-base-300/70">
                        {perennialPlotCount < MAX_PERENNIAL_PLOTS ? (
                          <button
                            type="button"
                            disabled={isVisiting || state.balanceVnd < perennialExpandPrice}
                            onClick={() => {
                              if (isVisiting || state.balanceVnd < perennialExpandPrice) return;
                              const nextIdx = perennialPlotCount + 1;
                              setState((prev) => ({
                                ...prev,
                                balanceVnd: prev.balanceVnd - perennialExpandPrice,
                                plots: [...prev.plots, createEmptyPlot('perennial', nextIdx)],
                                logs: [`Đã mở rộng thêm Bãi lâu năm Plot #${nextIdx} (-${formatVnd(perennialExpandPrice)}).`, ...prev.logs].slice(0, 30),
                              }));
                            }}
                            className="btn btn-xs btn-primary w-full h-7 min-h-0 rounded-sm text-[10px]"
                          >
                            + Mở Bãi lâu năm #{perennialPlotCount + 1} · {formatVnd(perennialExpandPrice)}
                          </button>
                        ) : (
                          <div className="text-[11px] text-success font-semibold">Đã mở tối đa {MAX_PERENNIAL_PLOTS} plots.</div>
                        )}
                      </div>
                    </div>

                    {/* Wetland Plot Expansion */}
                    <div className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-3 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs">Mở rộng Bãi ngập nước (10m²)</span>
                          <span className="badge badge-xs badge-ghost border border-base-300 font-mono">
                            {wetlandPlotCount}/{MAX_WETLAND_PLOTS} plots
                          </span>
                        </div>
                        <div className="text-[10px] opacity-75">
                          Mở thêm ô đất trồng rau muống, khoai môn, sen, bông súng, cải xoong. Giá khởi điểm 450,000 đ, ô sau gấp đôi ô trước.
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-base-300/70">
                        {wetlandPlotCount < MAX_WETLAND_PLOTS ? (
                          <button
                            type="button"
                            disabled={isVisiting || state.balanceVnd < wetlandExpandPrice}
                            onClick={() => {
                              if (isVisiting || state.balanceVnd < wetlandExpandPrice) return;
                              const nextIdx = wetlandPlotCount + 1;
                              setState((prev) => ({
                                ...prev,
                                balanceVnd: prev.balanceVnd - wetlandExpandPrice,
                                plots: [...prev.plots, createEmptyPlot('wetland', nextIdx)],
                                logs: [`Đã mở rộng thêm Bãi ngập nước Plot #${nextIdx} (-${formatVnd(wetlandExpandPrice)}).`, ...prev.logs].slice(0, 30),
                              }));
                            }}
                            className="btn btn-xs btn-primary w-full h-7 min-h-0 rounded-sm text-[10px]"
                          >
                            + Mở Bãi ngập nước #{wetlandPlotCount + 1} · {formatVnd(wetlandExpandPrice)}
                          </button>
                        ) : (
                          <div className="text-[11px] text-success font-semibold">Đã mở tối đa {MAX_WETLAND_PLOTS} plots.</div>
                        )}
                      </div>
                    </div>

                    {/* Fish Pond Construction & Access */}
                    <div className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-3 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs flex items-center gap-1.5">
                            {fishPond.status === 'locked' ? (
                              <Lock className="h-3.5 w-3.5 text-warning" />
                            ) : (
                              <Droplets className="h-3.5 w-3.5 text-info" />
                            )}
                            <span>{fishPond.status === 'locked' ? 'Mở & Xây dựng Hồ cá' : 'Khu vực Hồ Cá'}</span>
                          </span>
                          <span
                            className={`badge badge-xs font-mono ${
                              fishPond.status === 'ready' && !fishPond.needsSeasonTreatment
                                ? 'badge-success'
                                : fishPond.status === 'needs_treatment' || fishPond.needsSeasonTreatment
                                  ? 'badge-warning'
                                  : 'badge-info badge-outline'
                            }`}
                          >
                            {fishPond.status === 'locked' && formatVnd(SHOP_PRICES.fishPondUnlock)}
                            {fishPond.status === 'building' && `Đang xây (${fishPond.cyclesRemaining}c)`}
                            {fishPond.status === 'needs_treatment' && 'Cần xử lí hồ'}
                            {fishPond.status === 'needs_water' && 'Chờ bơm nước'}
                            {fishPond.status === 'pumping' && `Đang bơm (${fishPond.cyclesRemaining}c)`}
                            {fishPond.status === 'ready' && `Nước ${fishPond.waterQualityPct}%`}
                          </span>
                        </div>
                        <div className="text-[10px] opacity-75">
                          Xây hồ {FISH_POND_BUILD_CYCLES} cycle ({formatVnd(SHOP_PRICES.fishPondUnlock)}), xử lí hồ ({formatVnd(SHOP_PRICES.fishPondTreatment)}), bơm nước {FISH_POND_PUMP_CYCLES} cycle ({formatVnd(SHOP_PRICES.fishPondPump)}) và bảo dưỡng mỗi mùa ({formatVnd(SHOP_PRICES.fishPondSeasonMaintenance)}).
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-base-300/70">
                        {fishPond.status === 'locked' ? (
                          <button
                            type="button"
                            disabled={isVisiting || state.balanceVnd < SHOP_PRICES.fishPondUnlock}
                            onClick={() => {
                              if (isVisiting || state.balanceVnd < SHOP_PRICES.fishPondUnlock) return;
                              setState((prev) => startFishPondConstruction(prev));
                              setSubTab('garden');
                              setZoneTab('pond');
                            }}
                            className="btn btn-xs btn-primary w-full h-7 min-h-0 rounded-sm text-[10px]"
                          >
                            Mở &amp; Xây Hồ cá · {formatVnd(SHOP_PRICES.fishPondUnlock)}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSubTab('garden');
                              setZoneTab('pond');
                            }}
                            className="btn btn-xs btn-info btn-outline w-full h-7 min-h-0 rounded-sm text-[10px]"
                          >
                            Mở khu Hồ cá
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Farm Worker Hiring */}
                    <div className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-3 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-primary" />
                            <span>Thuê Nhân viên làm vườn</span>
                          </span>
                          <span
                            className={`badge badge-xs font-mono ${
                              farmWorker.hired ? 'badge-success' : 'badge-info badge-outline'
                            }`}
                          >
                            {farmWorker.hired ? `Còn ${farmWorker.cyclesRemaining}c` : `${formatVnd(SHOP_PRICES.hireWorker)} / mùa`}
                          </span>
                        </div>
                        <div className="text-[10px] opacity-75">
                          Tự động tưới nước, bắt sâu trước khi cắn hại và thu hoạch nông sản/quả vào Shipping Bin trong 10 cycle (1 mùa).
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-base-300/70">
                        <button
                          type="button"
                          disabled={isVisiting || state.balanceVnd < SHOP_PRICES.hireWorker}
                          onClick={() => setState((prev) => hireFarmWorker(prev))}
                          className="btn btn-xs btn-primary w-full h-7 min-h-0 rounded-sm text-[10px]"
                        >
                          {farmWorker.hired ? '+ Gia hạn 1 mùa (10c)' : 'Thuê 1 mùa (10c)'} · {formatVnd(SHOP_PRICES.hireWorker)}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {subTab === 'world' && (() => {
            const worldState = getWorldState(state);
            const activeLocation = WORLD_LOCATIONS.find((loc) => loc.id === worldLoc) ?? WORLD_LOCATIONS[0];
            const itemsList = Object.values(worldItems);
            const fishingRodCount = state.inventory.fishing_rod ?? 0;
            const crabTrapCount = state.inventory.crab_trap ?? 0;
            const fishTrapCount = state.inventory.fish_trap ?? 0;
            const netCount = state.inventory.fishing_net ?? 0;
            const activeTrapCount = worldState.activeTraps.filter((t) => t.kind !== 'cast_net').length;
            const activeNetCount = worldState.activeTraps.filter((t) => t.kind === 'cast_net').length;
            const totalBagValue = worldState.bag.reduce(
              (sum, entry) =>
                sum + Math.round(entry.qty * entry.unitPriceVnd * (marketMultipliers[entry.itemId] ?? 1)),
              0,
            );
            const formatCategoryBadge = (cat: WorldItemSpec['category']) => {
              switch (cat) {
                case 'wild_veg':
                  return 'Rau dại';
                case 'herb':
                  return 'Thuốc nam';
                case 'aquatic':
                  return 'Thủy sản';
                case 'material':
                  return 'Vật liệu';
              }
            };

            return (
              <div className="space-y-3">
                {/* World Header & Stamina Bar */}
                <div className="rounded-sm border border-base-300 bg-base-200/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sprout className="h-4 w-4 text-success" />
                      <div>
                        <div className="font-semibold text-sm">Thế Giới Tự Nhiên — Khám phá &amp; Thu thập</div>
                        <div className="text-[10px] opacity-75">
                          {state.season === 'rainy'
                            ? 'Mùa Mưa: Ốc, cua đồng, rau dớn và rau càng cua tăng sản lượng & tỉ lệ gặp.'
                            : 'Mùa Khô: Rau má, rau tầm bóp và củi khô dễ tìm & năng suất cao hơn.'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="badge badge-sm badge-info badge-outline font-bold">
                        Thể lực: {worldState.stamina}/{worldState.maxStamina} TL (+2/cycle)
                      </span>
                    </div>
                  </div>
                  <progress
                    className="progress progress-info w-full h-1.5"
                    value={worldState.stamina}
                    max={worldState.maxStamina}
                  />
                </div>

                {/* 4 Location Selector Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {WORLD_LOCATIONS.map((loc) => {
                    const isActive = loc.id === activeLocation.id;
                    const lakeTrapCount = loc.id === 'irrigation_lake' ? worldState.activeTraps.length : 0;
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => setWorldLoc(loc.id)}
                        className={`rounded-sm border p-2.5 text-left transition-colors space-y-1 ${
                          isActive
                            ? 'border-primary bg-primary/10'
                            : 'border-base-300 bg-base-200/40 hover:bg-base-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-xs">{loc.name}</span>
                          {lakeTrapCount > 0 && (
                            <span className="badge badge-xs badge-warning font-mono">{lakeTrapCount} bẫy</span>
                          )}
                        </div>
                        <div className="text-[10px] opacity-75 leading-snug">{loc.subtitle}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Active Location Activities */}
                <div className="rounded-sm border border-base-300 bg-base-200/40 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                    <div>
                      <div className="font-semibold text-xs">{activeLocation.name}</div>
                      <div className="text-[10px] opacity-75">{activeLocation.subtitle}</div>
                    </div>
                    <span className="font-mono text-[10px] opacity-80">
                      Cần câu trong kho: <strong>{fishingRodCount}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {activeLocation.directActivities.map((act) => {
                      const cost = getActivityStaminaCost(activeLocation.id, act);
                      const needsRod = activityRequiresFishingRod(act);
                      const hasRod = !needsRod || fishingRodCount > 0;
                      const drops = itemsList.filter(
                        (item) => item.locations.includes(activeLocation.id) && item.activities.includes(act),
                      );
                      return (
                        <div
                          key={act}
                          className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-100 p-2.5 gap-2"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-xs">{getWorldActivityLabel(act)}</span>
                              <span className="badge badge-xs badge-info badge-outline font-mono">-{cost} TL</span>
                            </div>
                            {needsRod && !hasRod && (
                              <div className="flex items-center justify-between gap-2 rounded-sm border border-warning/50 bg-warning/10 px-2 py-1 text-[10px] text-warning">
                                <span>Cần Cần câu để câu cá</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSubTab('town');
                                    setTownTab('supplies');
                                  }}
                                  className="underline font-semibold"
                                >
                                  Mua ở Thị trấn
                                </button>
                              </div>
                            )}
                            <div className="space-y-0.5 rounded-sm bg-base-200/50 p-1.5 font-mono text-[10px]">
                              {drops.map((d) => (
                                <div key={d.id} className="flex items-center justify-between gap-2">
                                  <span className="font-sans">{d.name}</span>
                                  <span className="opacity-80">
                                    {d.minQty === d.maxQty ? d.minQty : `${d.minQty}–${d.maxQty}`} {d.unit} ·{' '}
                                    {formatVnd(Math.round(d.basePriceVnd * (marketMultipliers[d.id] ?? 1)))}/{d.unit}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isVisiting || worldState.stamina < cost || !hasRod}
                            onClick={() =>
                              setState((prev) => performWorldActivity(prev, activeLocation.id, act, worldItems))
                            }
                            className="btn btn-xs btn-primary w-full h-7 min-h-0 rounded-sm text-[11px]"
                          >
                            {getWorldActivityLabel(act)} (-{cost} TL)
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Irrigation Lake Traps & Cast Nets */}
                  {activeLocation.supportsTraps && (
                    <div className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                        <div>
                          <div className="font-semibold text-xs">Đặt bẫy &amp; Thả lưới (Hồ thuỷ lợi)</div>
                          <div className="text-[10px] opacity-70">
                            Thu nhập thụ động theo cycle. Bẫy còn nguyên vẹn sẽ trả về kho sau khi gỡ!
                          </div>
                        </div>
                        <span className="font-mono text-[10px] opacity-80">
                          Đang đặt: {activeTrapCount}/{WORLD_MAX_TRAPS} bẫy · {activeNetCount}/{WORLD_MAX_NETS} lưới
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            {
                              kind: 'crab_trap' as WorldTrapKind,
                              label: 'Đặt bẫy cua (2c)',
                              owned: crabTrapCount,
                              full: activeTrapCount >= WORLD_MAX_TRAPS,
                              hint: 'Cua đồng, Ốc đắng',
                            },
                            {
                              kind: 'fish_trap' as WorldTrapKind,
                              label: 'Đặt bẫy cá (3c)',
                              owned: fishTrapCount,
                              full: activeTrapCount >= WORLD_MAX_TRAPS,
                              hint: 'Cá rô, Cá trê, Cá lóc',
                            },
                            {
                              kind: 'cast_net' as WorldTrapKind,
                              label: 'Thả lưới (4c)',
                              owned: netCount,
                              full: activeNetCount >= WORLD_MAX_NETS,
                              hint: '3 mẻ cá đồng lớn',
                            },
                          ] as const
                        ).map((trapOpt) => (
                          <div key={trapOpt.kind} className="rounded-sm border border-base-300 bg-base-200/40 p-2 space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span>{trapOpt.label}</span>
                              <span className="font-mono text-[10px] text-info">Kho: {trapOpt.owned}</span>
                            </div>
                            <div className="text-[10px] opacity-70">{trapOpt.hint}</div>
                            <button
                              type="button"
                              disabled={isVisiting || trapOpt.owned <= 0 || trapOpt.full}
                              onClick={() => setState((prev) => deployWorldTrap(prev, trapOpt.kind))}
                              className="btn btn-xs btn-outline btn-info w-full h-6 min-h-0 rounded-sm text-[10px]"
                            >
                              {trapOpt.owned <= 0 ? 'Chưa có (Mua ở Thị trấn)' : trapOpt.full ? 'Đầy chỗ' : 'Đặt ngay'}
                            </button>
                          </div>
                        ))}
                      </div>

                      {worldState.activeTraps.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                          {worldState.activeTraps.map((trap) => {
                            const isReady = trap.cyclesRemaining === 0;
                            return (
                              <div
                                key={trap.id}
                                className={`rounded-sm border p-2 space-y-1.5 text-[10px] font-mono ${
                                  isReady ? 'border-success/50 bg-success/10' : 'border-base-300 bg-base-200/40'
                                }`}
                              >
                                <div className="flex items-center justify-between font-sans font-semibold text-[11px]">
                                  <span>{getWorldActivityLabel(trap.kind)}</span>
                                  <span className={isReady ? 'text-success' : 'text-info'}>
                                    {isReady
                                      ? 'Sẵn sàng'
                                      : `${WORLD_TRAP_CYCLES[trap.kind] - trap.cyclesRemaining}/${trap.totalCycles}c`}
                                  </span>
                                </div>
                                {trap.damagedByStorm && (
                                  <div className="text-[10px] text-warning font-sans">Rách lưới do bão (-40% sản lượng)</div>
                                )}
                                <button
                                  type="button"
                                  disabled={isVisiting || !isReady}
                                  onClick={() =>
                                    setState((prev) => collectWorldTrap(prev, trap.id, worldItems))
                                  }
                                  className={`btn btn-xs w-full h-6 min-h-0 rounded-sm text-[10px] ${
                                    isReady ? 'btn-success' : 'btn-ghost border border-base-300'
                                  }`}
                                >
                                  {isReady ? 'Gỡ bẫy / Thu' : `Chờ thêm ${trap.cyclesRemaining} cycle`}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* World Exploration Bag -> Shipping Bin */}
                <div className="rounded-sm border border-base-300 bg-base-200/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                    <div className="flex items-center gap-2 font-semibold text-xs">
                      <Package className="h-4 w-4 text-primary" />
                      <span>
                        Kho Khám Phá ({worldState.bag.length} loại · Giá trị ~{formatVnd(totalBagValue)})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isVisiting || worldState.bag.length === 0}
                      onClick={() => setState((prev) => shipWorldBagToBin(prev))}
                      className="btn btn-xs btn-success h-6 min-h-0 rounded-sm text-[10px]"
                    >
                      Đẩy tất cả vào Shipping Bin
                    </button>
                  </div>

                  {worldState.bag.length === 0 ? (
                    <div className="p-4 text-center text-[11px] opacity-65">
                      Kho khám phá đang trống. Hãy chọn địa điểm bên trên để bắt đầu thu thập!
                    </div>
                  ) : (
                    <table className="table table-xs w-full font-mono text-[10px] bg-base-100 rounded-sm">
                      <thead>
                        <tr>
                          <th>Chiến lợi phẩm</th>
                          <th>Loại</th>
                          <th>Số lượng</th>
                          <th>Đơn giá</th>
                          <th>Ước tính</th>
                          <th className="text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody>
                        {worldState.bag.map((entry) => (
                          <tr key={entry.itemId}>
                            <td className="font-sans font-medium">{entry.name}</td>
                            <td>
                              <span className="badge badge-xs badge-ghost border border-base-300 text-[9px]">
                                {formatCategoryBadge(entry.category)}
                              </span>
                            </td>
                            <td>
                              {entry.qty} {entry.unit}
                            </td>
                            <td>{formatVnd(Math.round(entry.unitPriceVnd * (marketMultipliers[entry.itemId] ?? 1)))}</td>
                            <td className="text-success font-semibold">
                              {formatVnd(Math.round(entry.qty * entry.unitPriceVnd * (marketMultipliers[entry.itemId] ?? 1)))}
                            </td>
                            <td className="text-right">
                              <button
                                type="button"
                                disabled={isVisiting}
                                onClick={() => setState((prev) => shipWorldBagToBin(prev, entry.itemId))}
                                className="btn btn-xs btn-outline btn-success h-5 min-h-0 rounded-sm text-[9px]"
                              >
                                → Shipping Bin
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            );
          })()}

          {subTab === 'shipping' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-base-300 pb-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Wind className="h-4 w-4 text-primary" />
                  <span>Shipping Bin — Bán nông sản xoay vòng vốn</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isVisiting || state.shippingBin.length === 0}
                    onClick={() => setState((prev) => transferShippingBinToFridge(prev))}
                    className="btn btn-xs btn-warning btn-outline h-6 min-h-0 rounded-sm"
                  >
                    → Tủ lạnh Nhà hàng (0 đ)
                  </button>
                  <button
                    type="button"
                    disabled={state.shippingBin.length === 0}
                    onClick={handleShipAll}
                    className="btn btn-xs btn-success h-6 min-h-0 rounded-sm"
                  >
                    Bán tất cả
                  </button>
                </div>
              </div>

              {state.shippingBin.length === 0 ? (
                <div className="p-6 text-center opacity-60">
                  Shipping Bin đang trống. Hãy thu hoạch cây từ vườn để bỏ vào đây!
                </div>
              ) : (
                <table className="table table-xs w-full font-mono text-[11px] bg-base-200/40 rounded-sm">
                  <thead>
                    <tr>
                      <th>Nông sản</th>
                      <th>Trọng lượng</th>
                      <th>Ngoại hình</th>
                      <th>Đơn giá/kg</th>
                      <th className="text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.shippingBin.map((item) => (
                      <tr key={item.id}>
                        <td className="font-sans font-medium">
                          <div className="flex items-center gap-2">
                            <CropIcon
                              cropId={item.cropId}
                              iconSvg={crops[item.cropId]?.iconSvg}
                              iconUrl={crops[item.cropId]?.iconUrl}
                              zone={crops[item.cropId]?.zone}
                              size="sm"
                              title={item.name}
                            />
                            <span>{item.name}</span>
                          </div>
                        </td>
                        <td>{item.weightKg} kg</td>
                        <td>{item.appearancePct}%</td>
                        <td>{formatVnd(Math.round(item.unitPriceVnd * (marketMultipliers[item.cropId] ?? 1)))}</td>
                        <td className="text-right font-bold text-success">
                          {formatVnd(Math.round(item.weightKg * item.unitPriceVnd * (marketMultipliers[item.cropId] ?? 1)))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {subTab === 'neighbors' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-base-300 pb-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Users className="h-4 w-4 text-primary" />
                  <span>Ghé nhà hàng xóm (Dùng chung Server Cycle #{state.cycle})</span>
                </div>
                <button
                  type="button"
                  onClick={() => void syncWithServer()}
                  className="btn btn-xs btn-ghost border border-base-300 h-6 min-h-0 rounded-sm"
                >
                  Làm mới
                </button>
              </div>

              {neighbors.length === 0 ? (
                <div className="p-6 text-center opacity-60">
                  Chưa có người chơi nào khác trên server. Mở thêm tab ẩn danh hoặc tài khoản khác để ghé vườn nhau!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {neighbors.map((n) => (
                    <div
                      key={n.ownerId}
                      className="flex flex-col justify-between rounded-sm border border-base-300 bg-base-200/40 p-2.5 gap-2"
                    >
                      <div>
                        <div className="font-semibold text-xs">{n.displayName}</div>
                        <div className="font-mono text-[10px] opacity-65">@{n.username}</div>
                      </div>
                      <div className="grid grid-cols-2 gap-1 font-mono text-[10px] opacity-85">
                        <div>Vốn: {formatVnd(n.balanceVnd)}</div>
                        <div>Plot: {n.unlockedPlots}/30</div>
                        <div>Đang trồng: {n.plantedCount} ô</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void visitNeighborGarden(n.ownerId).then((res) => {
                            setVisitingOwner(res.owner);
                            setState(res.state);
                            setWorldNextTickAt(Date.now() + res.world.remainingMs);
                            setSubTab('garden');
                            setZoneTab('annual');
                            setSelectedPlotId('annual-1');
                          });
                        }}
                        className="btn btn-xs btn-primary h-6 min-h-0 gap-1 rounded-sm"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Ghé thăm vườn</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
