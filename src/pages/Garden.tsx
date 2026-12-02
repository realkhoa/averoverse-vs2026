import { useCallback, useEffect, useRef, useState } from 'react';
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
import { UiIcon, UiProgressBar } from '../components/StealthPrimitives';
import { useBackgroundMusic } from '../hooks/useBackgroundMusic';
import { StealthText } from '../utils/stealthText';
import { useUiMode } from '../utils/uiMode';
import {
  applyGardenActionPure,
  CHICKEN_SPECIES,
  computeExpandCoopSlotPrice,
  computeExpandCowSlotPrice,
  computeExpandDuckSlotPrice,
  computeExpandFishCagePrice,
  computeExpandPlotPrice,
  computeHarvestUnitPrice,
  computeMissingCoopMaterialsCost,
  computeMissingCowMaterialsCost,
  computeMissingDuckMaterialsCost,
  computePlotPlantCapacity,
  computeSoilSensorTelemetry,
  COOP_BUILD_CYCLES,
  COOP_INCUBATE_COST,
  COOP_INCUBATE_CYCLES,
  COOP_INCUBATE_EGGS,
  COOP_LABOR_AND_EXTRAS_COST,
  COOP_MATERIALS,
  COW_BARN_AREA_M2,
  COW_BARN_MATERIALS,
  COW_BUILD_CYCLES,
  COW_CHEESE_MILK_KG,
  COW_CHEESE_RECIPES,
  COW_CLEAN_COST,
  COW_LABOR_AND_EXTRAS_COST,
  COW_SPECIES,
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
  FISH_POND_BUILD_CYCLES,
  FISH_POND_PUMP_CYCLES,
  FISH_SPECIES,
  formatCropHarvestStages,
  getAvailableFreshMilkKg,
  getChickenCoopState,
  getCoopSlots,
  getCowBarnState,
  getCowSlots,
  getCropStageMilestones,
  getDuckCoopState,
  getDuckSlots,
  getFarmWorkerState,
  getFishPondCages,
  getFishPondState,
  getOwnedCoopMaterialQty,
  getPlotPlantCount,
  getSeedsPerPlant,
  MAX_ANNUAL_PLOTS,
  MAX_COOP_SLOTS,
  MAX_COW_SLOTS,
  MAX_DUCK_SLOTS,
  MAX_FISH_CAGES,
  MAX_PERENNIAL_PLOTS,
  MAX_WETLAND_PLOTS,
  PLOT_ATTACHMENTS,
  resolveMatureCheeseKind,
  SHOP_PRICES,
  type AttachmentKind,
  type ChickenFlockType,
  type CowCheeseKind,
  type CowFlockType,
  type CropSpec,
  type DuckFlockType,
  type GardenState,
  type PlotZone,
  type StarterTool,
} from '../garden/gardenEngine';
import {
  activityRequiresFishingRod,
  DEFAULT_WORLD_ITEMS,
  getActivityStaminaCost,
  getWorldActivityLabel,
  getWorldState,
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
  AUTH_CHANGED_EVENT,
  buildGameWebSocketUrl,
  fetchMarketOverview,
  fetchMyGarden,
  postGardenAction,
  visitNeighborGarden,
} from '../services/workerApi';
import type {
  GameSocketServerEvent,
  GardenActionPayload,
  GardenNeighborSummary,
} from '../../shared/types';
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

const ATTACHMENT_BADGE_CLASSES: Record<AttachmentKind, string> = {
  net: 'border-accent/50 bg-accent/15 text-accent',
  sprinkler: 'border-info/50 bg-info/15 text-info',
  trellis: 'border-warning/50 bg-warning/15 text-warning',
  drip_line: 'border-cyan-500/50 bg-cyan-500/15 text-cyan-400',
  mulch: 'border-amber-500/50 bg-amber-500/15 text-amber-400',
  greenhouse: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400',
  wind_stake: 'border-slate-400/50 bg-slate-400/15 text-slate-300',
  grow_light: 'border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-400',
  bee_box: 'border-yellow-500/50 bg-yellow-500/15 text-yellow-400',
  compost_bin: 'border-lime-500/50 bg-lime-500/15 text-lime-400',
  pheromone_trap: 'border-teal-500/50 bg-teal-500/15 text-teal-400',
  soil_sensor: 'border-sky-500/50 bg-sky-500/15 text-sky-400',
};

const ATTACHMENT_SVG_PATHS: Record<AttachmentKind, React.ReactNode> = {
  net: (
    <>
      <rect x="2" y="2" width="12" height="12" rx="1" />
      <path d="M6 2v12M10 2v12M2 6h12M2 10h12" />
    </>
  ),
  sprinkler: (
    <>
      <path d="M8 14V8M5 8h6" />
      <path d="M5 5L3 3M8 5V2M11 5l2-2" />
    </>
  ),
  trellis: <path d="M4 2v12M12 2v12M4 5h8M4 9h8M4 13h8" />,
  drip_line: (
    <>
      <path d="M2 5h12M5 5v2M11 5v2" />
      <path d="M5 10c0 1.4-1 2.2-1 2.2S3 11.4 3 10a1 1 0 0 1 2 0zM11 10c0 1.4-1 2.2-1 2.2S9 11.4 9 10a1 1 0 0 1 2 0z" />
    </>
  ),
  mulch: (
    <>
      <path d="M2 12h12M3 9h10M4 6l3 3M9 6l3 3" />
    </>
  ),
  greenhouse: (
    <>
      <path d="M2 13V7a6 6 0 0 1 12 0v6z" />
      <path d="M8 1v12M2 8h12" />
    </>
  ),
  wind_stake: (
    <>
      <path d="M8 2v12M4 14h8M8 5l4-2M8 7L4 5" />
    </>
  ),
  grow_light: (
    <>
      <path d="M3 4h10M5 4l1 4h4l1-4" />
      <path d="M5 11l-1 3M8 10v4M11 11l1 3" />
    </>
  ),
  bee_box: (
    <>
      <rect x="3" y="4" width="10" height="9" rx="1.5" />
      <path d="M3 7h10M3 10h10M7 4V2M9 4V2" />
    </>
  ),
  compost_bin: (
    <>
      <path d="M4 4h8l-1 9H5L4 4z" />
      <path d="M3 4h10M6 8c1-1.5 3-1.5 4 0" />
    </>
  ),
  pheromone_trap: (
    <>
      <path d="M8 2v2M5 4h6l-1 7H6L5 4zM7 11v3M9 11v3" />
    </>
  ),
  soil_sensor: (
    <>
      <path d="M8 7v7M5 14h6M6 5a3 3 0 0 1 4 0M4 3a6 6 0 0 1 8 0" />
    </>
  ),
};

const ATTACHMENT_ASCII_CODES: Record<AttachmentKind, string> = {
  net: 'N',
  sprinkler: 'S',
  trellis: 'T',
  drip_line: 'D',
  mulch: 'M',
  greenhouse: 'G',
  wind_stake: 'W',
  grow_light: 'L',
  bee_box: 'B',
  compost_bin: 'C',
  pheromone_trap: 'P',
  soil_sensor: 'I',
};

/**
 * @brief Renders a crisp Visual Studio-style icon badge (or pure ASCII tag in Stealth Mode) for any plot attachment.
 * @param kind AttachmentKind identifier.
 * @return Styled icon span element with descriptive tooltip from PLOT_ATTACHMENTS.
 */
function AttachmentIcon({ kind }: { kind: AttachmentKind }) {
  const { isStealth } = useUiMode();
  const spec = PLOT_ATTACHMENTS[kind];
  const colorClass = ATTACHMENT_BADGE_CLASSES[kind] ?? 'border-base-300 bg-base-200 text-base-content';
  if (isStealth) {
    return (
      <span
        title={`${spec.name}: ${spec.description}`}
        className={`inline-flex h-4 min-w-4 items-center justify-center rounded-sm border px-0.5 font-mono text-[9px] leading-none ${colorClass}`}
      >
        [{ATTACHMENT_ASCII_CODES[kind] ?? '?'}]
      </span>
    );
  }
  return (
    <span
      title={`${spec.name}: ${spec.description}`}
      className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border ${colorClass}`}
    >
      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
        {ATTACHMENT_SVG_PATHS[kind]}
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
  const [zoneTab, setZoneTab] = useState<PlotZone | 'pond' | 'coop' | 'duck' | 'cow'>(() => {
    const val = getQueryParam('gzone');
    return val === 'annual' ||
      val === 'perennial' ||
      val === 'wetland' ||
      val === 'pond' ||
      val === 'coop' ||
      val === 'duck' ||
      val === 'cow'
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
  const [authRevision, setAuthRevision] = useState(0);
  const [hydratedFromServer, setHydratedFromServer] = useState(false);
  const [marketMultipliers, setMarketMultipliers] = useState<Record<string, number>>({});
  const mutatingRef = useRef(false);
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
   * @brief Applies live Market item multipliers returned from /api/market, /api/garden/action, or /api/game/ws.
   */
  const applyMarketItems = useCallback((items?: Array<{ itemId: string; multiplier: number }>) => {
    if (!items || items.length === 0) return;
    const map: Record<string, number> = {};
    for (const it of items) {
      map[it.itemId] = it.multiplier;
    }
    setMarketMultipliers(map);
  }, []);

  /**
   * @brief Dispatches any Garden gameplay action to POST /api/garden/action (100% backend-authoritative).
   * @param action Discriminated GardenActionPayload.
   */
  const dispatchGardenAction = useCallback(
    async (action: GardenActionPayload) => {
      if (isVisiting) return;
      const optimistic = applyGardenActionPure(state, action, crops, worldItems, marketMultipliers);
      if (optimistic.ok) {
        setState(optimistic.state);
      }
      mutatingRef.current = true;
      try {
        const res = await postGardenAction(guestId, action);
        setState(res.state);
        setWorldNextTickAt(Date.now() + res.world.remainingMs);
        applyMarketItems(res.market?.items);
      } catch {
        // Ignore transient network errors
      } finally {
        mutatingRef.current = false;
      }
    },
    [guestId, isVisiting, applyMarketItems, state, crops, worldItems, marketMultipliers],
  );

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
          applyMarketItems(mkt.items);
        })
        .catch(() => {});
    } catch {
      setHydratedFromServer(true);
    }
  };

  useEffect(() => {
    const onAuthChanged = () => setAuthRevision((n) => n + 1);
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);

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
  }, [authRevision]);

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
   * @brief Persists read-only local cache and connects to /api/game/ws for real-time backend state pushes.
   */
  useEffect(() => {
    if (isVisiting) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, isVisiting]);

  useEffect(() => {
    if (!hydratedFromServer || isVisiting) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(buildGameWebSocketUrl(guestId));
        ws.onmessage = (evt) => {
          if (mutatingRef.current) return;
          try {
            const msg = JSON.parse(String(evt.data)) as GameSocketServerEvent;
            if (msg.type === 'welcome' || msg.type === 'state_sync') {
              if (msg.state) {
                setState(msg.state as GardenState);
              }
              setWorldNextTickAt(Date.now() + msg.world.remainingMs);
              const mkt = msg.market as { items?: Array<{ itemId: string; multiplier: number }> } | undefined;
              applyMarketItems(mkt?.items);
            }
          } catch {
            // Ignore malformed socket frames
          }
        };
        ws.onclose = () => {
          if (!closed) {
            reconnectTimer = window.setTimeout(connect, 5000);
          }
        };
      } catch {
        // Ignore transient socket creation failure
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // Ignore close error
      }
    };
  }, [hydratedFromServer, isVisiting, guestId, applyMarketItems, authRevision]);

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
   * @brief Refills the watering can using clean water (paid) or well water (free) on the backend.
   */
  const handleRefillWater = () => {
    void dispatchGardenAction({ type: 'refill_water' });
  };

  /**
   * @brief Waters the currently selected plot on the backend.
   */
  const handleWaterPlot = () => {
    if (!selectedPlot || !selectedPlot.cropId) return;
    void dispatchGardenAction({ type: 'water_plot', plotId: selectedPlot.id });
  };

  /**
   * @brief Plants a crop or perennial tree on the selected plot via backend D1 validation.
   */
  const handlePlant = () => {
    if (!selectedPlot || selectedPlot.cropId) return;
    void dispatchGardenAction({
      type: 'plant_plot',
      plotId: selectedPlot.id,
      cropId: selectedCropToPlant,
      useNurseryTray,
    });
  };

  /**
   * @brief Harvests mature crops (normal or overripe for seeds) into Shipping Bin via backend.
   * @param forSeeds Whether to harvest at seed stage (1/10 base price + bonus seed packet).
   */
  const handleHarvest = (forSeeds = false) => {
    if (!selectedPlot || !selectedPlot.cropId) return;
    void dispatchGardenAction({ type: 'harvest_plot', plotId: selectedPlot.id, forSeeds });
  };

  /**
   * @brief Purchases a supply or equipment item from Town via backend validation.
   * @param itemKey Inventory key or special action.
   */
  const buyItem = (itemKey: string, _cost?: number, _label?: string, qty = 1) => {
    if (itemKey.startsWith('seed_')) {
      const cropId = itemKey.slice('seed_'.length);
      const spec = crops[cropId];
      const large = Boolean(spec && !spec.isPerennial && qty >= spec.packetSize * 5);
      void dispatchGardenAction({ type: 'buy_seed_packet', cropId, large });
      return;
    }
    void dispatchGardenAction({ type: 'buy_shop_item', itemKey, qty });
  };

  /**
   * @brief Attaches any plot accessory from inventory onto the selected plot via backend.
   * @param kind AttachmentKind.
   */
  const attachToPlot = (kind: AttachmentKind) => {
    if (!selectedPlot || selectedPlot.attachments.includes(kind)) return;
    void dispatchGardenAction({ type: 'attach_plot', plotId: selectedPlot.id, kind });
  };

  /**
   * @brief Sells all items inside Shipping Bin atomically via backend Market & credits VND.
   */
  const handleShipAll = () => {
    if (state.shippingBin.length === 0) return;
    void dispatchGardenAction({ type: 'sell_shipping_bin' });
  };

  const zonePlots = state.plots.filter((p) => p.zone === zoneTab);
  const perennialPlotCount = state.plots.filter((p) => p.zone === 'perennial').length;
  const wetlandPlotCount = state.plots.filter((p) => p.zone === 'wetland').length;
  const fishPond = getFishPondState(state);
  const chickenCoop = getChickenCoopState(state);
  const duckCoop = getDuckCoopState(state);
  const cowBarn = getCowBarnState(state);
  const farmWorker = getFarmWorkerState(state);
  const availableCropsForZone = Object.values(crops).filter((c) => c.zone === selectedPlot?.zone);

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 font-semibold text-success">
            <UiIcon icon={Sprout} ascii="[GRD]" className="h-4 w-4" />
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
              <UiIcon icon={CloudRain} ascii="[RN]" className="h-3.5 w-3.5 text-info" />
            ) : (
              <UiIcon icon={Sun} ascii="[SUN]" className="h-3.5 w-3.5 text-warning" />
            )}
            <span>
              Mùa {state.season === 'rainy' ? 'Mưa (+25%)' : 'Khô (-10%)'} <StealthText text="·" />{' '}
              <strong className={state.weather === 'locust' ? 'text-error' : ''}>
                {formatWeatherLabel(state.weather)}
              </strong>
            </span>
          </span>

          <span className="flex items-center gap-1 text-[11px]">
            <UiIcon icon={Droplets} ascii="[H2O]" className="h-3.5 w-3.5 text-info" />
            <span>
              {state.waterSource === 'well' ? (
                <>
                  Giếng (<StealthText text="∞" />)
                </>
              ) : (
                `Nước sạch (${state.waterLevel}/${state.maxWater})`
              )}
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
              <UiIcon icon={ShoppingBag} ascii="[SHP]" className="h-3 w-3" />
              <span>Thị trấn</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('shipping')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2.5 text-[11px] ${
                subTab === 'shipping' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={Package} ascii="[BIN]" className="h-3 w-3" />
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
              <UiIcon icon={Users} ascii="[NBR]" className="h-3 w-3" />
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
                <UiIcon icon={VolumeX} ascii="[M]" className="h-3 w-3 opacity-60" />
              ) : (
                <UiIcon icon={Volume2} ascii="[S]" className="h-3 w-3 text-info" />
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
              onClick={() => void dispatchGardenAction({ type: 'reset_garden' })}
              className="btn btn-ghost btn-xs h-6 w-6 p-0"
              title="Reset Garden"
            >
              <UiIcon icon={RotateCcw} ascii="[RST]" className="h-3 w-3 opacity-65" />
            </button>
          )}
        </div>
      </div>

      {/* Visiting Neighbor Read-Only Banner */}
      {isVisiting && visitingOwner && (
        <div className="flex items-center justify-between gap-2 border-b border-info/40 bg-info/15 px-3 py-1.5 text-xs">
          <span className="flex items-center gap-1.5 font-medium">
            <UiIcon icon={Eye} ascii="[OBS]" className="h-3.5 w-3.5 text-info" />
            <span>
              Đang ghé thăm vườn của <strong>{visitingOwner.displayName}</strong> (@{visitingOwner.username}) <StealthText text="—" /> Chế độ chỉ xem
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
            <UiIcon icon={ArrowLeft} ascii="<-" className="h-3 w-3" />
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
                <UiIcon icon={Wrench} ascii="[TLS]" className="h-3 w-3" /> Starter Tools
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
                          <UiIcon icon={Bird} ascii="[BRD]" className="h-3.5 w-3.5" /> Đang có chim đậu (giúp ăn bớt sâu)
                        </div>
                      )}
                      {selectedPlot.hasPest && (
                        <div className="flex items-center gap-1 text-error text-[11px] font-semibold">
                          <UiIcon icon={Bug} ascii="[PST]" className="h-3.5 w-3.5" /> Có sâu! Cần bắt sâu / xịt thuốc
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
                            onClick={() => void dispatchGardenAction({ type: 'top_fertilize', plotId: selectedPlot.id })}
                            disabled={(state.inventory.topFertilizer ?? 0) <= 0}
                            className="btn btn-xs btn-outline h-6 min-h-0 rounded-sm"
                          >
                            Bón thúc ({state.inventory.topFertilizer ?? 0})
                          </button>
                        )}
                        {selectedPlot.zone === 'perennial' && selectedPlot.cropId && state.hasBirds && (
                        <div className="flex items-center gap-1 text-success text-[11px] font-semibold">
                          <UiIcon icon={Bird} ascii="[BRD]" className="h-3.5 w-3.5" /> Đang có chim đậu (giúp ăn bớt sâu)
                        </div>
                      )}
                      {selectedPlot.hasPest && (
                          <button
                            type="button"
                            onClick={() => void dispatchGardenAction({ type: 'clear_pest', plotId: selectedPlot.id })}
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
                              void dispatchGardenAction({ type: 'thin_perennial_fruit', plotId: selectedPlot.id })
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
                        onClick={() => void dispatchGardenAction({ type: 'till_plot', plotId: selectedPlot.id })}
                        className="btn btn-xs btn-primary h-6 min-h-0 rounded-sm"
                      >
                        Cuốc đất
                      </button>
                    )}
                    {!selectedPlot.baseFertilized && (
                      <button
                        type="button"
                        disabled={(state.inventory.baseFertilizer ?? 0) <= 0}
                        onClick={() => void dispatchGardenAction({ type: 'base_fertilize', plotId: selectedPlot.id })}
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
                    void dispatchGardenAction({
                      type: 'set_plot_worker_config',
                      plotId: selectedPlot.id,
                      workerCropId: e.target.value || null,
                    })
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
                      void dispatchGardenAction({
                        type: 'set_plot_worker_config',
                        plotId: selectedPlot.id,
                        workerHarvestMode: 'sell',
                      })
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
                      void dispatchGardenAction({
                        type: 'set_plot_worker_config',
                        plotId: selectedPlot.id,
                        workerHarvestMode: 'seed',
                      })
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

              {/* Plot Attachments & IoT Telemetry */}
              <div className="border-t border-base-300 pt-2 space-y-1.5">
                {selectedPlot.cropId &&
                  selectedPlot.attachments.includes('soil_sensor') &&
                  crops[selectedPlot.cropId] &&
                  (() => {
                    const spec = crops[selectedPlot.cropId!];
                    const telem = computeSoilSensorTelemetry(
                      selectedPlot,
                      spec,
                      state.season,
                      marketMultipliers[spec.id] ?? 1,
                    );
                    return (
                      <div className="rounded-sm border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 text-[10px] space-y-0.5 font-mono">
                        <div className="font-semibold text-sky-400">
                          <StealthText text={`📡 Cảm biến IoT · Tốc độ: +${telem.growthPerCycle}/cycle`} />
                        </div>
                        <div className="flex flex-wrap justify-between gap-1 opacity-90">
                          <span>
                            <StealthText
                              text={
                                telem.cyclesToHarvest === 0
                                  ? '✅ Đủ độ chín thu hoạch'
                                  : `⏱ Còn ~${telem.cyclesToHarvest}c thu hoạch`
                              }
                            />
                            {telem.cyclesToSeed !== null ? (
                              <StealthText
                                text={telem.cyclesToSeed === 0 ? ' · Đủ hạt' : ` · ${telem.cyclesToSeed}c lấy hạt`}
                              />
                            ) : (
                              ''
                            )}
                          </span>
                          <span className="text-warning font-semibold">
                            ~{formatVnd(telem.estimatedValueVnd)}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                    Phụ kiện Plot ({selectedPlot.attachments.length}/{Object.keys(PLOT_ATTACHMENTS).length})
                  </span>
                  {(state.inventory.mat_rice_husk ?? 0) > 0 && !isVisiting && (
                    <button
                      type="button"
                      onClick={() => void dispatchGardenAction({ type: 'craft_mulch' })}
                      title="Dùng 1 Trấu lót nền (mat_rice_husk) ép thành 1 Màng phủ rơm rạ miễn phí"
                      className="btn btn-xs btn-outline btn-warning h-5 min-h-0 px-1.5 text-[9px] rounded-sm"
                    >
                      Ép Màng phủ từ Trấu ({state.inventory.mat_rice_husk})
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(PLOT_ATTACHMENTS) as AttachmentKind[]).map((att) => {
                    const installed = selectedPlot.attachments.includes(att);
                    const spec = PLOT_ATTACHMENTS[att];
                    const count = state.inventory[att] ?? 0;
                    return (
                      <button
                        key={att}
                        type="button"
                        title={`${spec.name} (${formatVnd(spec.price)}): ${spec.description}`}
                        disabled={isVisiting || installed || count <= 0}
                        onClick={() => attachToPlot(att)}
                        className={`btn btn-xs h-6 min-h-0 gap-1 px-1.5 text-[10px] rounded-sm ${
                          installed
                            ? 'btn-success btn-outline opacity-90'
                            : 'btn-ghost border border-base-300'
                        }`}
                      >
                        <AttachmentIcon kind={att} />
                        <span>
                          {spec.shortLabel} {installed ? <StealthText text="✓" /> : `(${count})`}
                        </span>
                      </button>
                    );
                  })}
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
                  { key: 'cowBarn', label: 'Chăm sóc Chuồng bò' },
                  { key: 'worldExplore', label: 'Khai phá Thế giới' },
                  { key: 'prioritizeRestaurant', label: 'Ưu tiên món Nhà hàng' },
                ] as const
              ).map((item) => (
                <label key={item.key} className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isVisiting}
                    checked={farmWorker.tasks[item.key]}
                    onChange={() => void dispatchGardenAction({ type: 'toggle_worker_task', task: item.key })}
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
                onChange={() => void dispatchGardenAction({ type: 'toggle_worker_auto_renew' })}
                className="checkbox checkbox-xs"
              />
              <span>Tự gia hạn mỗi mùa ({formatVnd(SHOP_PRICES.hireWorker)})</span>
            </label>
            <button
              type="button"
              disabled={isVisiting || state.balanceVnd < SHOP_PRICES.hireWorker}
              onClick={() => void dispatchGardenAction({ type: 'hire_worker' })}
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
                      <UiIcon icon={Lock} ascii="[LOCK]" className="h-3 w-3" />
                    ) : (
                      <UiIcon icon={Droplets} ascii="[H2O]" className="h-3 w-3 text-info" />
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
                      <UiIcon icon={Lock} ascii="[LOCK]" className="h-3 w-3" />
                    ) : (
                      <UiIcon icon={Bird} ascii="[CHK]" className="h-3 w-3 text-warning" />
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
                      <UiIcon icon={Lock} ascii="[LOCK]" className="h-3 w-3" />
                    ) : (
                      <UiIcon icon={Droplets} ascii="[DCK]" className="h-3 w-3 text-info" />
                    )}
                    <span>Chuồng vịt</span>
                    {duckCoop.status === 'building' && (
                      <span className="font-mono text-[9px] text-warning">({duckCoop.cyclesRemaining}c)</span>
                    )}
                    {duckCoop.needsBedding && (
                      <span className="font-mono text-[9px] text-warning">(Rửa rãnh)</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoneTab('cow')}
                    className={`btn btn-xs h-6 min-h-0 gap-1 rounded-sm ${zoneTab === 'cow' ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
                  >
                    {cowBarn.status === 'locked' ? (
                      <UiIcon icon={Lock} ascii="[LOCK]" className="h-3 w-3" />
                    ) : (
                      <UiIcon icon={Wrench} ascii="[COW]" className="h-3 w-3 text-warning" />
                    )}
                    <span>Chuồng bò {COW_BARN_AREA_M2}m²</span>
                    {cowBarn.status === 'building' && (
                      <span className="font-mono text-[9px] text-warning">({cowBarn.cyclesRemaining}c)</span>
                    )}
                    {cowBarn.needsCleaning && (
                      <span className="font-mono text-[9px] text-warning">(Rửa nền)</span>
                    )}
                  </button>
                </div>

                {zoneTab === 'annual' && state.unlockedAnnualPlots < MAX_ANNUAL_PLOTS && (() => {
                  const expandPrice = computeExpandPlotPrice(state.unlockedAnnualPlots);
                  return (
                    <button
                      type="button"
                      disabled={isVisiting || state.balanceVnd < expandPrice}
                      onClick={() => void dispatchGardenAction({ type: 'expand_plot', zone: 'annual' })}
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
                      onClick={() => void dispatchGardenAction({ type: 'expand_plot', zone: 'perennial' })}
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
                      onClick={() => void dispatchGardenAction({ type: 'expand_plot', zone: 'wetland' })}
                      className="btn btn-xs btn-outline btn-primary h-6 min-h-0 rounded-sm"
                    >
                      + Mở rộng Bãi ngập nước ({formatVnd(expandPrice)})
                    </button>
                  );
                })()}
              </div>

              {state.weather === 'locust' && (
                <div className="flex items-center gap-2 rounded-sm border border-error/50 bg-error/15 px-2.5 py-1.5 text-[11px] text-error font-semibold">
                  <UiIcon icon={Bug} ascii="[BUG]" className="h-3.5 w-3.5 shrink-0" />
                  <span>Dịch châu chấu đang hoành hành! Các plot không căng lưới che đã bị ăn sạch.</span>
                </div>
              )}

              {state.hasBirds && (
                <div className="flex items-center gap-2 rounded-sm border border-success/40 bg-success/10 px-2.5 py-1 text-[11px]">
                  <UiIcon icon={Bird} ascii="[BRD]" className="h-3.5 w-3.5 text-success" />
                  <span>Vườn cây lâu năm đang thu hút chim ăn bớt sâu bệnh cho các plot!</span>
                </div>
              )}

              {zoneTab === 'cow' ? (
                <div className="rounded-sm border border-base-300 bg-base-200/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-2">
                    <div className="flex items-center gap-2">
                      <UiIcon icon={Wrench} ascii="[COW]" className="h-4 w-4 text-warning" />
                      <div>
                        <div className="font-semibold text-xs">
                          Chuồng Bò {COW_BARN_AREA_M2} m² (Mái tôn 2 dốc · Khung thép · Nền bê tông 10 cm)
                        </div>
                        <div className="text-[10px] opacity-70">
                          Dự toán 12 hạng mục vật tư kỹ thuật + {COW_BUILD_CYCLES} cycle thi công. Nuôi Bò sữa (Sữa tươi) & Bò thịt (Thịt bò 3B).
                        </div>
                      </div>
                    </div>
                    <span
                      className={`badge badge-sm font-mono ${
                        cowBarn.status === 'ready'
                          ? cowBarn.needsCleaning
                            ? 'badge-warning'
                            : 'badge-success'
                          : 'badge-info badge-outline'
                      }`}
                    >
                      {cowBarn.status === 'locked' && 'Chưa xây'}
                      {cowBarn.status === 'building' && `Đang xây (${cowBarn.cyclesRemaining}/${COW_BUILD_CYCLES}c)`}
                      {cowBarn.status === 'ready' && (cowBarn.needsCleaning ? 'Cần rửa chuồng' : 'Hoạt động tốt')}
                    </span>
                  </div>

                  {cowBarn.status === 'locked' && (() => {
                    const missingCost = computeMissingCowMaterialsCost(state);
                    const allReady = COW_BARN_MATERIALS.every(
                      (mat) => getOwnedCoopMaterialQty(state, mat.key) >= mat.requiredQty,
                    );
                    return (
                      <div className="space-y-3">
                        <div className="overflow-x-auto rounded-sm border border-base-300 bg-base-100">
                          <table className="table table-xs w-full">
                            <thead>
                              <tr className="bg-base-200 text-[10px]">
                                <th>Hạng mục vật tư (90 m²)</th>
                                <th className="text-right">Đã có / Cần</th>
                                <th className="text-right">Đơn giá</th>
                                <th className="text-right">Thành tiền (thiếu)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {COW_BARN_MATERIALS.map((mat) => {
                                const owned = getOwnedCoopMaterialQty(state, mat.key);
                                const ok = owned >= mat.requiredQty;
                                const missQty = Math.max(0, mat.requiredQty - owned);
                                return (
                                  <tr key={mat.key} className="hover:bg-base-200/40">
                                    <td className="font-medium">{mat.name}</td>
                                    <td className={`text-right font-mono ${ok ? 'text-success font-semibold' : 'text-warning'}`}>
                                      {owned}/{mat.requiredQty} {mat.unit}
                                    </td>
                                    <td className="text-right font-mono opacity-75">
                                      {formatVnd(mat.unitPriceVnd)}/{mat.unit}
                                    </td>
                                    <td className="text-right font-mono">
                                      {missQty > 0 ? formatVnd(missQty * mat.unitPriceVnd) : <span className="text-success">Đủ</span>}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 p-2.5">
                          <div className="text-[11px] space-y-0.5">
                            <div>
                              Vật tư còn thiếu: <strong className="font-mono text-warning">{formatVnd(missingCost)}</strong> · Nhân công dựng khung & nền 10cm:{' '}
                              <strong className="font-mono">{formatVnd(COW_LABOR_AND_EXTRAS_COST)}</strong>
                            </div>
                            <div className="text-[10px] opacity-70">
                              Chuồng hoàn thiện gồm 2 ô nuôi bò (mở rộng tối đa {MAX_COW_SLOTS} ô) + thu hồi Phân lót hữu cơ mỗi lần rửa chuồng.
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {missingCost > 0 && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < missingCost}
                                onClick={() => void dispatchGardenAction({ type: 'cow_buy_materials' })}
                                className="btn btn-xs btn-warning h-7 min-h-0 rounded-sm"
                              >
                                Mua đủ vật tư · {formatVnd(missingCost)}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={
                                isVisiting ||
                                !allReady ||
                                state.balanceVnd < COW_LABOR_AND_EXTRAS_COST
                              }
                              onClick={() => void dispatchGardenAction({ type: 'cow_build' })}
                              className="btn btn-xs btn-primary h-7 min-h-0 rounded-sm"
                            >
                              Khởi công ({COW_BUILD_CYCLES}c) · {formatVnd(COW_LABOR_AND_EXTRAS_COST)}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {cowBarn.status === 'building' && (
                    <div className="rounded-sm border border-info/40 bg-base-100 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>Đang thi công Chuồng bò 90m² (đổ nền bê tông 10cm, khung thép, mái tôn 2 dốc)...</span>
                        <span className="font-mono text-info">
                          {COW_BUILD_CYCLES - cowBarn.cyclesRemaining}/{COW_BUILD_CYCLES} cycle (Còn {cowBarn.cyclesRemaining}c)
                        </span>
                      </div>
                      <UiProgressBar
                        tone="warning"
                        className="w-full h-2"
                        value={COW_BUILD_CYCLES - cowBarn.cyclesRemaining}
                        max={COW_BUILD_CYCLES}
                        width={20}
                      />
                    </div>
                  )}

                  {cowBarn.status === 'ready' && (() => {
                    const slots = getCowSlots(cowBarn);
                    const nextSlotPrice = computeExpandCowSlotPrice(slots.length);
                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 px-3 py-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-3 font-mono">
                            <span className={cowBarn.cleanlinessPct >= 70 ? 'text-success font-semibold' : 'text-warning font-semibold'}>
                              Độ sạch nền bê tông: {cowBarn.cleanlinessPct}%
                            </span>
                            <span className="opacity-70">Rửa chuồng tặng +1 Phân lót hữu cơ</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isVisiting || state.balanceVnd < COW_CLEAN_COST}
                              onClick={() => void dispatchGardenAction({ type: 'cow_clean' })}
                              className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm"
                            >
                              Rửa chuồng & Ủ phân · {formatVnd(COW_CLEAN_COST)}
                            </button>
                            {slots.length < MAX_COW_SLOTS && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < nextSlotPrice}
                                onClick={() => void dispatchGardenAction({ type: 'cow_expand' })}
                                className="btn btn-xs btn-outline btn-primary h-6 min-h-0 rounded-sm"
                              >
                                + Mở Ô bò #{slots.length + 1} ({formatVnd(nextSlotPrice)})
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {slots.map((slot) => {
                            const spec = slot.flockType ? COW_SPECIES[slot.flockType] : null;
                            const beefReady =
                              slot.flockType === 'beef_cattle' &&
                              spec !== null &&
                              slot.stage >= spec.harvestCycles;
                            return (
                              <div
                                key={slot.id}
                                className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-1.5"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-mono font-semibold">Ô bò #{slot.index}</span>
                                  {slot.flockType ? (
                                    <span
                                      className={`badge badge-xs font-mono ${
                                        beefReady
                                          ? 'badge-success'
                                          : slot.fedThisCycle
                                            ? 'badge-info'
                                            : 'badge-warning'
                                      }`}
                                    >
                                      {beefReady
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
                                      Đàn: {slot.cowCount} con · {slot.stage}/{spec.harvestCycles}c
                                      {slot.flockType === 'dairy_cow'
                                        ? ` · Vắt ${slot.batchesDone}/${spec.maxBatches} lứa`
                                        : ''}
                                    </div>
                                    <div className="flex gap-1 pt-0.5">
                                      {!slot.fedThisCycle && !beefReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting || state.balanceVnd < spec.feedCostPerCycle}
                                          onClick={() => void dispatchGardenAction({ type: 'cow_feed', slotId: slot.id })}
                                          className="btn btn-xs btn-info flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Cho ăn · {formatVnd(spec.feedCostPerCycle)}
                                        </button>
                                      )}
                                      {beefReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting}
                                          onClick={() => void dispatchGardenAction({ type: 'cow_harvest', slotId: slot.id })}
                                          className="btn btn-xs btn-success flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Xuất chuồng Thịt bò
                                        </button>
                                      )}
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex gap-1 pt-1">
                                    {(['dairy_cow', 'beef_cattle'] as CowFlockType[]).map((ft) => {
                                      const cSpec = COW_SPECIES[ft];
                                      return (
                                        <button
                                          key={ft}
                                          type="button"
                                          disabled={isVisiting || state.balanceVnd < cSpec.stockPrice}
                                          onClick={() => void dispatchGardenAction({ type: 'cow_stock', slotId: slot.id, flockType: ft })}
                                          className="btn btn-xs btn-outline btn-warning flex-1 h-6 min-h-0 rounded-sm text-[9px]"
                                        >
                                          {ft === 'dairy_cow' ? 'Bò sữa' : 'Bò thịt'} ({formatVnd(cSpec.stockPrice)})
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Cow Cheese Vat & Butter Churn */}
                        {(() => {
                          const vat = cowBarn.cheeseVat ?? {
                            active: false,
                            targetKind: 'mozzarella_cheese' as CowCheeseKind,
                            cyclesElapsed: 0,
                            milkUsedKg: 0,
                          };
                          const availMilk = getAvailableFreshMilkKg(state);
                          const matureKind = resolveMatureCheeseKind(vat);
                          const goalSpec = COW_CHEESE_RECIPES[vat.targetKind];
                          const matureSpec = matureKind ? COW_CHEESE_RECIPES[matureKind] : null;
                          return (
                            <div className="rounded-sm border border-warning/40 bg-warning/5 p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/30 pb-1.5">
                                <div>
                                  <div className="font-semibold text-xs text-warning">
                                    <StealthText text={`🧀 Bể Ủ Phô Mai & Ép Bơ Sữa Bò (${COW_CHEESE_MILK_KG} kg Sữa tươi / mẻ)`} />
                                  </div>
                                  <div className="text-[10px] opacity-80">
                                    Sữa bò tươi sẵn dùng (Bin + Tủ lạnh Bistro): <strong>{availMilk} kg</strong> · Có thể thu sớm mốc Mozzarella (2c) hoặc ủ tiếp lên Cheddar (4c) / Lâu năm (7c).
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 text-[10px]">
                                  <span className="opacity-75">NV tự ủ:</span>
                                  <select
                                    disabled={isVisiting}
                                    value={cowBarn.autoCheeseTarget ?? ''}
                                    onChange={(e) =>
                                      void dispatchGardenAction({
                                        type: 'cow_cheese_auto',
                                        targetKind: (e.target.value || null) as CowCheeseKind | null,
                                      })
                                    }
                                    className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-100 text-[10px]"
                                  >
                                    <option value="">Tắt (Giữ sữa tươi)</option>
                                    {(Object.keys(COW_CHEESE_RECIPES) as CowCheeseKind[]).map((ck) => (
                                      <option key={ck} value={ck}>
                                        Tự làm: {COW_CHEESE_RECIPES[ck].name} ({COW_CHEESE_RECIPES[ck].ageCycles}c)
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {vat.active ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 px-3 py-2 text-[11px]">
                                  <div className="space-y-0.5">
                                    <div className="font-semibold">
                                      Đang ủ {vat.milkUsedKg} kg sữa → Mục tiêu:{' '}
                                      <span className="text-warning">{goalSpec.name}</span>
                                    </div>
                                    <div className="font-mono text-[10px] opacity-80">
                                      Tiến độ: {vat.cyclesElapsed}/{goalSpec.ageCycles} cycle
                                      {matureSpec ? ` · Đã đạt mốc: ${matureSpec.name} (${matureSpec.outputKg} kg)` : ' · Đang lên men...'}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isVisiting || !matureSpec}
                                    onClick={() => void dispatchGardenAction({ type: 'cow_cheese_harvest' })}
                                    className="btn btn-xs btn-success h-7 min-h-0 rounded-sm"
                                  >
                                    {matureSpec
                                      ? `Thu ${matureSpec.outputKg}kg ${matureSpec.name}`
                                      : `Chờ đủ ${vat.targetKind === 'cow_butter' ? 1 : 2} cycle`}
                                  </button>
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                  {(Object.keys(COW_CHEESE_RECIPES) as CowCheeseKind[]).map((ck) => {
                                    const r = COW_CHEESE_RECIPES[ck];
                                    return (
                                      <button
                                        key={ck}
                                        type="button"
                                        disabled={isVisiting || availMilk < r.milkInputKg}
                                        onClick={() => void dispatchGardenAction({ type: 'cow_cheese_start', targetKind: ck })}
                                        title={r.desc}
                                        className="flex flex-col items-start rounded-sm border border-base-300 bg-base-100 hover:border-warning p-2 text-left transition-colors disabled:opacity-50"
                                      >
                                        <div className="flex items-center justify-between w-full gap-1">
                                          <span className="font-semibold text-[11px] text-warning truncate">
                                            {r.name}
                                          </span>
                                          <span className="badge badge-xs badge-ghost font-mono">
                                            {r.ageCycles}c
                                          </span>
                                        </div>
                                        <div className="font-mono text-[10px] opacity-80 mt-0.5">
                                          {r.milkInputKg}kg sữa → {r.outputKg}kg · {formatVnd(r.basePricePerKg)}/kg
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}
                </div>
              ) : zoneTab === 'duck' ? (
                <div className="rounded-sm border border-base-300 bg-base-200/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-2">
                    <div className="flex items-center gap-2">
                      <UiIcon icon={Droplets} ascii="[DCK]" className="h-4 w-4 text-info" />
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
                                onClick={() => void dispatchGardenAction({ type: 'duck_buy_materials' })}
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
                              onClick={() => void dispatchGardenAction({ type: 'duck_build' })}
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
                      <UiProgressBar
                        tone="info"
                        className="w-full h-2"
                        value={DUCK_BUILD_CYCLES - duckCoop.cyclesRemaining}
                        max={DUCK_BUILD_CYCLES}
                        width={20}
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
                                onClick={() => void dispatchGardenAction({ type: 'duck_clean' })}
                                className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm text-[10px]"
                              >
                                Rửa rãnh & thay trấu ({(state.inventory.mat_rice_husk ?? 0) >= 1 ? '1 m³ trấu' : '350,000 đ'})
                              </button>
                            )}
                            {slots.length < MAX_DUCK_SLOTS && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < nextSlotPrice}
                                onClick={() => void dispatchGardenAction({ type: 'duck_expand' })}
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
                              onClick={() => void dispatchGardenAction({ type: 'duck_incubate' })}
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
                                          onClick={() => void dispatchGardenAction({ type: 'duck_feed', slotId: slot.id })}
                                          className="btn btn-xs btn-info flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Cho ăn · {formatVnd(spec.feedCostPerCycle)}
                                        </button>
                                      )}
                                      {meatReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting}
                                          onClick={() => void dispatchGardenAction({ type: 'duck_harvest', slotId: slot.id })}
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
                                          onClick={() => void dispatchGardenAction({ type: 'duck_stock', slotId: slot.id, flockType: ft, useDucklings: useHatched })}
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
                      <UiIcon icon={Bird} ascii="[CHK]" className="h-4 w-4 text-warning" />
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
                                onClick={() => void dispatchGardenAction({ type: 'chicken_buy_materials' })}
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
                              onClick={() => void dispatchGardenAction({ type: 'chicken_build' })}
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
                      <UiProgressBar
                        tone="info"
                        className="w-full h-2"
                        value={COOP_BUILD_CYCLES - chickenCoop.cyclesRemaining}
                        max={COOP_BUILD_CYCLES}
                        width={20}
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
                                onClick={() => void dispatchGardenAction({ type: 'chicken_clean' })}
                                className="btn btn-xs btn-warning h-6 min-h-0 rounded-sm text-[10px]"
                              >
                                Thay trấu ({(state.inventory.mat_rice_husk ?? 0) >= 1 ? 'Dùng 1 m³ trấu' : '300,000 đ'})
                              </button>
                            )}
                            {slots.length < MAX_COOP_SLOTS && (
                              <button
                                type="button"
                                disabled={isVisiting || state.balanceVnd < nextSlotPrice}
                                onClick={() => void dispatchGardenAction({ type: 'chicken_expand' })}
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
                              onClick={() => void dispatchGardenAction({ type: 'chicken_incubate' })}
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
                                          onClick={() => void dispatchGardenAction({ type: 'chicken_feed', slotId: slot.id })}
                                          className="btn btn-xs btn-info flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                        >
                                          Cho ăn · {formatVnd(spec.feedCostPerCycle)}
                                        </button>
                                      )}
                                      {meatReady && (
                                        <button
                                          type="button"
                                          disabled={isVisiting}
                                          onClick={() => void dispatchGardenAction({ type: 'chicken_harvest', slotId: slot.id })}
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
                                          onClick={() => void dispatchGardenAction({ type: 'chicken_stock', slotId: slot.id, flockType: ft, useChicks })}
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
                      <UiIcon icon={Droplets} ascii="[DCK]" className="h-4 w-4 text-info" />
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
                        onClick={() => void dispatchGardenAction({ type: 'fish_pond_build' })}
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
                      <UiProgressBar
                        tone="info"
                        className="w-full h-2"
                        value={FISH_POND_BUILD_CYCLES - fishPond.cyclesRemaining}
                        max={FISH_POND_BUILD_CYCLES}
                        width={20}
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
                        onClick={() => void dispatchGardenAction({ type: 'fish_pond_treat' })}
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
                        onClick={() => void dispatchGardenAction({ type: 'fish_pond_pump' })}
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
                      <UiProgressBar
                        tone="primary"
                        className="w-full h-2"
                        value={FISH_POND_PUMP_CYCLES - fishPond.cyclesRemaining}
                        max={FISH_POND_PUMP_CYCLES}
                        width={20}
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
                      <UiProgressBar
                        tone={fishPond.waterQualityPct < 80 ? 'warning' : 'success'}
                        className="w-full h-2"
                        value={fishPond.waterQualityPct}
                        max={100}
                        width={20}
                      />
                      {fishPond.needsSeasonTreatment ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-warning/50 bg-warning/10 px-2.5 py-2">
                          <span className="text-[11px] text-warning font-semibold">
                            Đã sang mùa mới! Cần xử lý nước để phục hồi chất lượng nước lên 100%.
                          </span>
                          <button
                            type="button"
                            disabled={isVisiting || state.balanceVnd < SHOP_PRICES.fishPondSeasonMaintenance}
                            onClick={() => void dispatchGardenAction({ type: 'fish_pond_season_water' })}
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
                                    onClick={() => void dispatchGardenAction({ type: 'fish_pond_expand' })}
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
                                              onClick={() => void dispatchGardenAction({ type: 'fish_pond_feed', cageId: cage.id })}
                                              className="btn btn-xs btn-info flex-1 h-6 min-h-0 rounded-sm text-[10px]"
                                            >
                                              Cho ăn · {formatVnd(spec.feedCostPerCycle)}
                                            </button>
                                          )}
                                          {isMature && (
                                            <button
                                              type="button"
                                              disabled={isVisiting}
                                              onClick={() => void dispatchGardenAction({ type: 'fish_pond_harvest', cageId: cage.id })}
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
                                            void dispatchGardenAction({
                                              type: 'fish_pond_stock',
                                              cageId: cage.id,
                                              speciesId: chosenFish.id,
                                            })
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
                        <div className="flex items-start justify-between gap-1 text-[10px] font-mono opacity-85">
                          <span className="shrink-0">#{plot.index}</span>
                          <div className="flex flex-wrap items-center justify-end gap-0.5">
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
                                  {plot.attachments.includes('soil_sensor') &&
                                    (() => {
                                      const telem = computeSoilSensorTelemetry(
                                        plot,
                                        spec,
                                        state.season,
                                        marketMultipliers[spec.id] ?? 1,
                                      );
                                      return (
                                        <StealthText
                                          text={
                                            telem.cyclesToHarvest === 0
                                              ? ' · 📡 Sẵn'
                                              : ` · 📡 ${telem.cyclesToHarvest}c`
                                          }
                                        />
                                      );
                                    })()}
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
                                <UiIcon icon={Bird} ascii="[BRD]" className="h-3 w-3" />
                                <span>Chim</span>
                              </span>
                            )}
                            {plot.hasPest && <UiIcon icon={Bug} ascii="[!]" className="h-3 w-3 text-error" />}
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
                subtitle: 'Gắn trực tiếp lên từng ô đất và được giữ lại vĩnh viễn sau khi thu hoạch (12 loại).',
                items: (Object.keys(PLOT_ATTACHMENTS) as AttachmentKind[]).map((att) => ({
                  key: att,
                  name: PLOT_ATTACHMENTS[att].name,
                  desc: PLOT_ATTACHMENTS[att].description,
                  price: PLOT_ATTACHMENTS[att].price,
                })),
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
                      <UiIcon icon={ShoppingBag} ascii="[SHP]" className="h-4 w-4 text-primary" />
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
                        <UiIcon icon={Droplets} ascii="[H2O]" className="h-3 w-3 text-info" />
                        {state.waterSource === 'well' ? (
                          <>
                            Giếng <StealthText text="∞" />
                          </>
                        ) : (
                          `Nước ${state.waterLevel}/${state.maxWater}`
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1 border-t border-base-300 pt-2">
                    {(
                      [
                        { id: 'seeds', label: `Hạt giống (${seedCrops.length})` },
                        { id: 'nursery', label: `Vườn ươm lâu năm (${perennialCrops.length})` },
                        { id: 'supplies', label: 'Vật tư & Máy móc (20)' },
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
                      <UiIcon icon={Bird} ascii="[BRD]" className="h-4 w-4 text-success shrink-0" />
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
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-1.5">
                          <div>
                            <div className="font-semibold text-xs">{sec.title}</div>
                            <div className="text-[10px] opacity-70">{sec.subtitle}</div>
                          </div>
                          {sec.title === 'Máy móc & Phụ kiện Plot' && (
                            <button
                              type="button"
                              disabled={isVisiting || (state.inventory.mat_rice_husk ?? 0) < 1}
                              onClick={() => void dispatchGardenAction({ type: 'craft_mulch' })}
                              className="btn btn-xs btn-outline btn-warning h-6 min-h-0 rounded-sm text-[10px]"
                            >
                              Ép 1 Trấu lót nền → 1 Màng phủ ({state.inventory.mat_rice_husk ?? 0} Trấu)
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {sec.items.map((item) => {
                            const owned = state.inventory[item.key] ?? 0;
                            const isAttachment = item.key in PLOT_ATTACHMENTS;
                            return (
                              <div
                                key={item.key}
                                className="flex items-center justify-between gap-3 rounded-sm border border-base-300 bg-base-100 p-2.5"
                              >
                                <div className="space-y-0.5 min-w-0">
                                  <div className="flex items-center gap-2">
                                    {isAttachment && <AttachmentIcon kind={item.key as AttachmentKind} />}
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
                              onClick={() => void dispatchGardenAction({ type: 'dig_well' })}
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
                            onClick={() => void dispatchGardenAction({ type: 'expand_plot', zone: 'annual' })}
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
                            onClick={() => void dispatchGardenAction({ type: 'expand_plot', zone: 'perennial' })}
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
                            onClick={() => void dispatchGardenAction({ type: 'expand_plot', zone: 'wetland' })}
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
                              <UiIcon icon={Lock} ascii="[LOCK]" className="h-3.5 w-3.5 text-warning" />
                            ) : (
                              <UiIcon icon={Droplets} ascii="[H2O]" className="h-3.5 w-3.5 text-info" />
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
                              void dispatchGardenAction({ type: 'fish_pond_build' });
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
                            <UiIcon icon={Users} ascii="[WRK]" className="h-3.5 w-3.5 text-primary" />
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
                          onClick={() => void dispatchGardenAction({ type: 'hire_worker' })}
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
                      <UiIcon icon={Sprout} ascii="[WLD]" className="h-4 w-4 text-success" />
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
                  <UiProgressBar
                    tone="info"
                    className="w-full h-1.5"
                    value={worldState.stamina}
                    max={worldState.maxStamina}
                    width={24}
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
                              void dispatchGardenAction({
                                type: 'world_activity',
                                locationId: activeLocation.id,
                                activityId: act,
                              })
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
                              onClick={() => void dispatchGardenAction({ type: 'world_deploy_trap', trapKind: trapOpt.kind })}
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
                                    void dispatchGardenAction({ type: 'world_collect_trap', trapId: trap.id })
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
                      <UiIcon icon={Package} ascii="[BAG]" className="h-4 w-4 text-primary" />
                      <span>
                        Kho Khám Phá ({worldState.bag.length} loại · Giá trị ~{formatVnd(totalBagValue)})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isVisiting || worldState.bag.length === 0}
                      onClick={() => void dispatchGardenAction({ type: 'world_ship_bag' })}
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
                                onClick={() => void dispatchGardenAction({ type: 'world_ship_bag', itemId: entry.itemId })}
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
                  <UiIcon icon={Wind} ascii="[BIN]" className="h-4 w-4 text-primary" />
                  <span>Shipping Bin <StealthText text="—" /> Bán nông sản xoay vòng vốn</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isVisiting || state.shippingBin.length === 0}
                    onClick={() => void dispatchGardenAction({ type: 'transfer_to_fridge' })}
                    className="btn btn-xs btn-warning btn-outline h-6 min-h-0 rounded-sm"
                  >
                    <StealthText text="→ Tủ lạnh Nhà hàng (0 đ)" />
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
                  <UiIcon icon={Users} ascii="[NBR]" className="h-4 w-4 text-primary" />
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
                        <UiIcon icon={Eye} ascii="[OBS]" className="h-3 w-3" />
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
