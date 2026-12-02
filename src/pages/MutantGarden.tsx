import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameSocketClientMessage, GameSocketServerEvent } from '../../shared/types';
import { StealthText } from '../utils/stealthText';
import {
  CROP_PATCHES_PER_TAB,
  CROPS_PER_TAB,
  EFFECT_NAMES_VI,
  EFFECTS,
  EVENT_NAMES_VI,
  EVENTS,
  FERTILIZERS,
  FRUIT_PATCHES_PER_TAB,
  GREENHOUSE_PRICES,
  MAX_BREED_PARENTS,
  MAX_HYBRIDS,
  MAX_TABS,
  MIN_BREED_PARENTS,
  MUTANT_DAILY_QUESTS,
  PHASE_NAMES_VI,
  PLANT_THIRST_MS,
  PLOTS_PER_PATCH,
  PRESTIGE_SHOP,
  PRESTIGE_UPGRADE_COSTS,
  SEED_CATALYST_PRICE,
  SEED_MAKER_MAX_JOBS,
  SEED_MAKER_YIELD,
  SEED_NAMES_VI,
  SEEDS,
  SOIL_START,
  SPLICE_MAX_BONUS,
  SPRAYS,
  SUPPLY_NAMES_VI,
  SYNERGY_NAMES_VI,
  TOOL_NAMES_VI,
  TOOLS,
  TREE_NAMES_VI,
  TREES,
  TREES_PER_TAB,
  type AnyItemId,
  type AnySeedId,
  type EffectId,
  type FertilizerId,
  type HybridId,
  type MutantGardenAction,
  type MutantGardenState,
  type SeasonSnapshot,
  type SprayId,
  type TreeId,
} from '../mutant/mutantCatalog';
import {
  applyMutantGardenAction,
  bagValue,
  createInitialMutantGarden,
  cropSellPrice,
  dailyQuestsForState,
  effectsMultiplier,
  farmingXpThreshold,
  gardenCounts,
  greenhouseCapacity,
  hybridBreedCost,
  hybridOdds,
  isCropSlotOpen,
  isHybridId,
  itemNameVi,
  nextPatchPrice,
  nextTabPrice,
  plotSynergyAt,
  plotView,
  prestigeTierForSeed,
  resolveSeed,
  resolvedCropEffects,
  resolvedTreeEffects,
  seasonAt,
  soilRenovateCost,
  treeById,
} from '../mutant/mutantEngine';
import {
  formatAsciiDuration,
  formatCompactCoins,
  renderAsciiProgressBar,
  renderEmptyCellAscii,
  renderPlotCellAscii,
  renderTreeCellAscii,
} from '../mutant/mutantAscii';
import {
  AUTH_CHANGED_EVENT,
  buildGameWebSocketUrl,
  buyMutantSeedFromMarket,
  cancelMutantSeedListing,
  fetchMutantGardenState,
  fetchMutantSeedMarket,
  listMutantSeedOnMarket,
  postMutantGardenAction,
  type MutantSeedMarketListing,
} from '../services/workerApi';

/**
 * @file src/pages/MutantGarden.tsx
 * @brief Pure ASCII Terminal workspace implementing DynoFreeChat's real-time Mutant Garden mechanics.
 * @details Adapted from DynoFreeChat (MIT License, Copyright (c) 2026 Nguyen Ba Khoa).
 * Communicates strictly with the authoritative Worker+D1 backend via REST & GameSessionDO WebSockets.
 */

const GUEST_ID_KEY = 'averoverse_garden_guest_id';

type MutantSubTab = 'garden' | 'greenhouse' | 'nursery' | 'shop' | 'bag' | 'codex';
type ShopCategoryFilter = 'all' | 'quick' | 'regrow' | 'flower' | 'prestige';

/**
 * @brief Retrieves or provisions the shared persistent guest identifier matching Garden & Bistro.
 * @return Stable guest identifier string.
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

/**
 * @brief Renders an interactive pure-ASCII button styled to preserve strict terminal typography.
 */
function AsciiBtn(props: {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly tone?: 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';
  readonly active?: boolean;
}) {
  const toneStyles: Record<NonNullable<typeof props.tone>, string> = {
    default: 'border-base-300 text-base-content hover:border-primary hover:text-primary',
    primary: 'border-primary/70 text-primary hover:bg-primary hover:text-primary-content',
    secondary: 'border-secondary/70 text-secondary hover:bg-secondary hover:text-secondary-content',
    success: 'border-success/70 text-success hover:bg-success hover:text-success-content',
    warning: 'border-warning/70 text-warning hover:bg-warning hover:text-warning-content',
    error: 'border-error/70 text-error hover:bg-error hover:text-error-content',
    info: 'border-info/70 text-info hover:bg-info hover:text-info-content',
  };
  const chosenTone = toneStyles[props.tone ?? 'default'];
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className={`font-mono text-[11px] leading-tight px-1.5 py-0.5 border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
        props.active ? 'bg-primary text-primary-content border-primary font-bold' : `bg-base-100 ${chosenTone}`
      }`}
    >
      [{props.label}]
    </button>
  );
}

/**
 * @brief Interactive pure-ASCII Mutant Garden page workspace rendered inside EditorWell.
 * @return React JSX workspace element.
 */
export function MutantGarden() {
  const guestId = useMemo(() => getOrCreateGuestId(), []);
  const [state, setState] = useState<MutantGardenState>(() =>
    createInitialMutantGarden(guestId, Date.now()),
  );
  const [serverSeason, setServerSeason] = useState<SeasonSnapshot | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const [wsConnected, setWsConnected] = useState(false);
  const [authRevision, setAuthRevision] = useState(0);
  const [subTab, setSubTab] = useState<MutantSubTab>('garden');
  const [activeGardenTab, setActiveGardenTab] = useState(0);
  const [selectedCropSlot, setSelectedCropSlot] = useState<number>(0);
  const [selectedTreeSlot, setSelectedTreeSlot] = useState<number | null>(null);
  const [selectedGhSlot, setSelectedGhSlot] = useState<number>(0);
  const [activeSeed, setActiveSeed] = useState<AnySeedId>('carrot');
  const [activeSeedEffects, setActiveSeedEffects] = useState<readonly EffectId[]>([]);
  const [activeTreeSapling, setActiveTreeSapling] = useState<TreeId>('apple');
  const [activeFertilizer, setActiveFertilizer] = useState<FertilizerId>('compost');
  const [activeSpray, setActiveSpray] = useState<SprayId>('goldenSpray');
  const [moveTargetInput, setMoveTargetInput] = useState<string>('2');
  const [shopFilter, setShopFilter] = useState<ShopCategoryFilter>('all');
  const [nurseryParents, setNurseryParents] = useState<AnyItemId[]>([]);
  const [renameHybridId, setRenameHybridId] = useState<HybridId | null>(null);
  const [renameHybridDraft, setRenameHybridDraft] = useState<string>('');
  const [statusLog, setStatusLog] = useState<string>(
    '> Sẵn sàng. Chọn ô đất, gieo hạt và nhớ [Tưới nước] ngay để cây bắt đầu phát triển!',
  );
  const [statusOk, setStatusOk] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [marketListings, setMarketListings] = useState<readonly MutantSeedMarketListing[]>([]);
  const [p2pUnitPrice, setP2pUnitPrice] = useState<string>('50000');
  const wsRef = useRef<WebSocket | null>(null);

  const now = clockMs + serverOffsetMs;
  const liveSeason = useMemo(() => serverSeason ?? seasonAt(now), [serverSeason, now]);

  /** @brief Refreshes open P2P mutated seed listings from D1. */
  const refreshMarket = useCallback(async () => {
    try {
      const res = await fetchMutantSeedMarket();
      setMarketListings(res.listings);
    } catch {
      // Non-fatal background market refresh
    }
  }, []);

  /** @brief Synchronizes local Mutant Garden clock delta from server timestamps. */
  const applyServerSnapshot = useCallback(
    (nextState: MutantGardenState, season: SeasonSnapshot, serverTimeMs?: number) => {
      if (typeof serverTimeMs === 'number') {
        setServerOffsetMs(serverTimeMs - Date.now());
      }
      setState(nextState);
      setServerSeason(season);
    },
    [],
  );

  /** @brief Hydrates authoritative Mutant Garden state via HTTP REST endpoint. */
  const refreshFromHttp = useCallback(async () => {
    try {
      const payload = await fetchMutantGardenState(guestId);
      applyServerSnapshot(payload.state, payload.season, payload.serverTimeMs);
    } catch (err) {
      setStatusOk(false);
      setStatusLog(
        `! Lỗi kết nối server: ${err instanceof Error ? err.message : 'Không xác định'}`,
      );
    }
  }, [applyServerSnapshot, guestId]);

  useEffect(() => {
    const onAuthChanged = () => setAuthRevision((r) => r + 1);
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);

  useEffect(() => {
    void refreshFromHttp();
    void refreshMarket();
  }, [refreshFromHttp, refreshMarket, authRevision]);

  useEffect(() => {
    if (subTab === 'shop') {
      void refreshMarket();
    }
  }, [subTab, refreshMarket]);

  useEffect(() => {
    const id = window.setInterval(() => setClockMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Recompute SeasonSnapshot cleanly when 5-min wave or 20-min phase crosses a boundary locally
  useEffect(() => {
    if (serverSeason && now >= serverSeason.phase.endsAt) {
      setServerSeason(seasonAt(now));
    } else if (serverSeason && now >= serverSeason.restockAt) {
      setServerSeason(seasonAt(now));
    }
  }, [now, serverSeason]);

  useEffect(() => {
    const url = buildGameWebSocketUrl(guestId);
    const socket = new WebSocket(url);
    wsRef.current = socket;

    socket.onopen = () => {
      setWsConnected(true);
    };
    socket.onclose = () => {
      setWsConnected(false);
    };
    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as GameSocketServerEvent;
        if (msg.type === 'welcome') {
          if (msg.mutantState && msg.mutantSeason) {
            applyServerSnapshot(
              msg.mutantState as MutantGardenState,
              msg.mutantSeason as SeasonSnapshot,
              msg.serverTimeMs,
            );
          }
        } else if (msg.type === 'mutant_sync') {
          applyServerSnapshot(
            msg.state as MutantGardenState,
            msg.season as SeasonSnapshot,
            msg.serverTimeMs,
          );
        } else if (msg.type === 'action_result') {
          setStatusOk(msg.ok);
          if (msg.actionLog) {
            setStatusLog(`${msg.ok ? '>' : '!'} ${msg.actionLog}`);
          }
        }
      } catch {
        // Ignore non-JSON frames
      }
    };

    return () => {
      socket.close();
      if (wsRef.current === socket) wsRef.current = null;
    };
  }, [applyServerSnapshot, authRevision, guestId]);

  /**
   * @brief Dispatches an authoritative action via WebSocket if connected, otherwise via HTTP POST.
   * @param action Discriminated {@link MutantGardenAction}.
   */
  const dispatchAction = useCallback(
    async (action: MutantGardenAction) => {
      const optimistic = applyMutantGardenAction(state, action, now);
      if (optimistic.ok) {
        setState(optimistic.state);
        setStatusOk(true);
        setStatusLog(`> ${optimistic.actionLog}`);
      } else {
        setStatusOk(false);
        setStatusLog(`! ${optimistic.actionLog}`);
      }
      try {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          const frame: GameSocketClientMessage = {
            type: 'mutant_action',
            requestId: `mg-${Date.now().toString(36)}`,
            action,
          };
          ws.send(JSON.stringify(frame));
        } else {
          setBusy(true);
          const res = await postMutantGardenAction(guestId, action);
          applyServerSnapshot(res.state, res.season, res.serverTimeMs);
          setStatusOk(res.ok);
          setStatusLog(`${res.ok ? '>' : '!'} ${res.actionLog}`);
        }
      } catch (err) {
        setStatusOk(false);
        setStatusLog(`! ${err instanceof Error ? err.message : 'Thao tác thất bại'}`);
      } finally {
        setBusy(false);
      }
    },
    [applyServerSnapshot, guestId, now, state],
  );

  const counts = useMemo(() => gardenCounts(state, now), [state, now]);
  const bagSummary = useMemo(() => bagValue(state, liveSeason), [state, liveSeason]);
  const ghCapacity = useMemo(() => greenhouseCapacity(state.greenhouseLevel), [state.greenhouseLevel]);
  const nextPrestigeCost = PRESTIGE_UPGRADE_COSTS[state.prestige];
  const ownedSeeds = useMemo(
    () =>
      Object.entries(state.bag.seeds)
        .filter((entry): entry is [AnySeedId, number] => (entry[1] ?? 0) > 0)
        .sort((a, b) => (isHybridId(a[0]) ? -1 : isHybridId(b[0]) ? 1 : a[0].localeCompare(b[0]))),
    [state.bag.seeds],
  );

  const ownedMutatedSeeds = useMemo(
    () => (state.bag.mutatedSeeds ?? []).filter((entry) => entry.qty > 0),
    [state.bag.mutatedSeeds],
  );
  const seedMakerJobs = useMemo(() => state.seedMakerJobs ?? [], [state.seedMakerJobs]);
  const readySeedJobsCount = useMemo(
    () => seedMakerJobs.filter((job) => now >= job.readyAt).length,
    [seedMakerJobs, now],
  );
  const urgentThirstyCount = useMemo(
    () =>
      state.plots.filter(
        (p) =>
          p !== null &&
          !p.dead &&
          !p.watered &&
          now - p.plantedAt >= PLANT_THIRST_MS - 2 * 60 * 60_000,
      ).length,
    [state.plots, now],
  );
  const dailyQuests = useMemo(() => dailyQuestsForState(state, now), [state, now]);
  const catalystUsedToday = state.lastCatalystDay === dailyQuests.dayKey;

  /** @brief Lists mutated seed packets on the Mutant Garden P2P market. */
  const handleListMutatedSeed = useCallback(
    async (seed: AnySeedId, effects: readonly EffectId[], qty: number) => {
      const unitPrice = Math.max(100, Math.floor(Number(p2pUnitPrice) || 50_000));
      setBusy(true);
      try {
        const res = await listMutantSeedOnMarket(guestId, { seed, effects, qty, unitPrice });
        applyServerSnapshot(res.state, res.season);
        setMarketListings(res.listings);
        setStatusOk(res.ok);
        setStatusLog(
          res.ok
            ? `> Đã rao bán ${qty} hạt ${itemNameVi(seed, state.hybrids, true)} giá ${formatCompactCoins(unitPrice)}c/hạt lên Chợ P2P!`
            : `! ${res.error ?? 'Rao bán thất bại'}`,
        );
      } finally {
        setBusy(false);
      }
    },
    [applyServerSnapshot, guestId, p2pUnitPrice, state.hybrids],
  );

  /** @brief Buys `qty` mutated seed packets from a P2P listing. */
  const handleBuyMutatedListing = useCallback(
    async (listingId: string, qty: number) => {
      setBusy(true);
      try {
        const res = await buyMutantSeedFromMarket(guestId, listingId, qty);
        applyServerSnapshot(res.state, res.season);
        setMarketListings(res.listings);
        setStatusOk(res.ok);
        setStatusLog(res.ok ? `> Đã mua ${qty} hạt đột biến từ Chợ P2P!` : `! ${res.error ?? 'Mua thất bại'}`);
      } finally {
        setBusy(false);
      }
    },
    [applyServerSnapshot, guestId],
  );

  /** @brief Cancels seller's own P2P mutated seed listing. */
  const handleCancelMutatedListing = useCallback(
    async (listingId: string) => {
      setBusy(true);
      try {
        const res = await cancelMutantSeedListing(guestId, listingId);
        applyServerSnapshot(res.state, res.season);
        setMarketListings(res.listings);
        setStatusOk(res.ok);
        setStatusLog(res.ok ? '> Đã hủy đơn bán P2P và thu hồi hạt về túi.' : `! ${res.error ?? 'Hủy thất bại'}`);
      } finally {
        setBusy(false);
      }
    },
    [applyServerSnapshot, guestId],
  );
  const seedMakerStacks = useMemo(
    () =>
      state.bag.crops
        .map((stack, index) => ({ stack, index }))
        .filter(({ stack }) => Boolean(resolveSeed(stack.item as AnySeedId, state.hybrids))),
    [state.bag.crops, state.hybrids],
  );
  const activeSeedQty = useMemo(() => {
    if (activeSeedEffects.length === 0) return state.bag.seeds[activeSeed] ?? 0;
    const found = ownedMutatedSeeds.find(
      (entry) =>
        entry.seed === activeSeed &&
        entry.effects.length === activeSeedEffects.length &&
        entry.effects.every((eff, i) => eff === activeSeedEffects[i]),
    );
    return found?.qty ?? 0;
  }, [activeSeed, activeSeedEffects, ownedMutatedSeeds, state.bag.seeds]);
  const activeSeedLabel = useMemo(() => {
    const base = itemNameVi(activeSeed, state.hybrids, true);
    if (activeSeedEffects.length === 0) return base;
    return `${base} [${activeSeedEffects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}]`;
  }, [activeSeed, activeSeedEffects, state.hybrids]);

  const selectedIsTree = selectedTreeSlot !== null;
  const selectedCropPlot = !selectedIsTree ? (state.plots[selectedCropSlot] ?? null) : null;
  const selectedTreePlot = selectedIsTree ? (state.trees[selectedTreeSlot] ?? null) : null;
  const tabBaseCropSlot = activeGardenTab * CROPS_PER_TAB;
  const tabBaseTreeSlot = activeGardenTab * TREES_PER_TAB;
  const openPatchesInTab = state.unlockedPatches[activeGardenTab] ?? 1;

  // Pick a valid owned normal or mutated seed if the currently selected palette seed ran out
  useEffect(() => {
    if (activeSeedQty > 0) return;
    if (ownedMutatedSeeds.length > 0) {
      setActiveSeed(ownedMutatedSeeds[0]!.seed);
      setActiveSeedEffects(ownedMutatedSeeds[0]!.effects);
      return;
    }
    if (ownedSeeds.length > 0) {
      setActiveSeed(ownedSeeds[0]![0]);
      setActiveSeedEffects([]);
    }
  }, [activeSeedQty, ownedMutatedSeeds, ownedSeeds]);

  const phaseRem = Math.max(0, liveSeason.phase.endsAt - now);
  const restockRem = Math.max(0, liveSeason.restockAt - now);

  /** @brief Filters shop offers according to active category pill. */
  const filteredOffers = useMemo(() => {
    const herbFlower = new Set(['lavender', 'sunflower', 'rose', 'daffodil', 'tulip', 'daisy', 'lotus', 'moonflower', 'emberLily']);
    return SEEDS.filter((seed) => {
      if (shopFilter === 'quick') return !seed.regrow && !seed.prestigeOnly && seed.growMs <= 20 * 60_000;
      if (shopFilter === 'regrow') return seed.regrow;
      if (shopFilter === 'flower') return herbFlower.has(seed.id);
      if (shopFilter === 'prestige') return Boolean(seed.prestigeOnly || seed.rare);
      return true;
    }).map((seed) => {
      const dynamicOffer = liveSeason.shopOffers.find((o) => o.seed === seed.id);
      const stock = dynamicOffer ? (state.shopStock[seed.id] ?? dynamicOffer.stock) : 0;
      return {
        seed,
        buyPrice: dynamicOffer?.price ?? seed.buy,
        sellPrice: liveSeason.prices[seed.id] ?? seed.sell,
        stock,
        inRotation: Boolean(dynamicOffer),
        reqPrestige: prestigeTierForSeed(seed.id),
      };
    });
  }, [liveSeason.prices, liveSeason.shopOffers, shopFilter, state.shopStock]);

  /** @brief Computes all unique bag/seed parent candidates for Nursery cross-breeding. */
  const nurseryCandidates = useMemo(() => {
    const map = new Map<AnyItemId, number>();
    for (const [seedId, qty] of Object.entries(state.bag.seeds)) {
      if ((qty ?? 0) > 0) map.set(seedId as AnyItemId, (map.get(seedId as AnyItemId) ?? 0) + qty!);
    }
    for (const stack of state.bag.crops) {
      if (stack.qty > 0) map.set(stack.item, (map.get(stack.item) ?? 0) + stack.qty);
    }
    return Array.from(map.entries());
  }, [state.bag.crops, state.bag.seeds]);

  const breedOdds = useMemo(
    () => hybridOdds(Math.max(MIN_BREED_PARENTS, nurseryParents.length), state.spliceBonus),
    [nurseryParents.length, state.spliceBonus],
  );

  return (
    <div className="h-full w-full overflow-auto bg-base-100 text-base-content font-mono text-xs p-2 sm:p-3 select-text">
      <div className="max-w-7xl mx-auto space-y-2">
        {/* ==================== PURE ASCII TOP HEADER ==================== */}
        <pre className="border border-base-300 bg-base-200/70 p-2 overflow-x-auto leading-snug text-[11px]">
          {`+========================================================================================+\n`}
          {`| MUTANT GARDEN :: ASCII EDITION       [WS:${wsConnected ? 'ONLINE ' : 'HTTP   '}]  [REV:#${String(state.rev).padEnd(4)}]  [NÔNG DÂN LV.${String(state.farmingLevel).padEnd(2)} ${state.farmingXp}/${farmingXpThreshold(state.farmingLevel)} XP] |\n`}
          {`+----------------------------------------------------------------------------------------+\n`}
          {`| Xu: ${formatCompactCoins(state.coins).padEnd(11)} | Prestige: P${state.prestige} | Gen Lai: +${String(state.spliceBonus).padEnd(2)}/${SPLICE_MAX_BONUS}% | Khám phá: ${String(state.discoveredEffects.length).padStart(2)}/${EFFECTS.length} Gen         |\n`}
          {`| Ô đất: [Chín:${String(counts.ready).padStart(2)}] [Đang lớn:${String(counts.growing).padStart(2)}] [Cần tưới:${String(counts.thirsty).padStart(2)}] [Sâu:${String(counts.pest).padStart(2)}] [Chết:${String(counts.dead).padStart(2)}] [Trống:${String(counts.free).padStart(2)}]      |\n`}
          {`| Pha: ${PHASE_NAMES_VI[liveSeason.phase.id].padEnd(10)} (${formatAsciiDuration(phaseRem).padStart(5)}) | Thời tiết: ${(liveSeason.events.length > 0 ? liveSeason.events.map((e) => EVENT_NAMES_VI[e.id]).join(' + ') : 'Yên ắng').padEnd(36)} |\n`}
          {`| Chợ đổi hạt: ${formatAsciiDuration(restockRem).padStart(5)} | Tin chợ: ${liveSeason.news.titleVi.padEnd(47)} |\n`}
          {`+========================================================================================+`}
        </pre>

        {/* ==================== SUB-TAB BAR & STATUS LOG ==================== */}
        <div className="flex flex-wrap items-center justify-between gap-2 border border-base-300 bg-base-200/40 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <AsciiBtn
              label="1:Vườn 3x3"
              active={subTab === 'garden'}
              onClick={() => setSubTab('garden')}
            />
            <AsciiBtn
              label={`2:Nhà Kính (${ghCapacity}/81)`}
              active={subTab === 'greenhouse'}
              tone="info"
              onClick={() => setSubTab('greenhouse')}
            />
            <AsciiBtn
              label={`3:Ươm & Máy Tạo Hạt (${state.hybrids.length}${seedMakerJobs.length > 0 ? ` · ${readySeedJobsCount}/${seedMakerJobs.length} hạt` : ''})`}
              active={subTab === 'nursery'}
              tone="primary"
              onClick={() => setSubTab('nursery')}
            />
            <AsciiBtn
              label="4:Chợ & Vật Tư"
              active={subTab === 'shop'}
              tone="warning"
              onClick={() => setSubTab('shop')}
            />
            <AsciiBtn
              label={`5:Túi (${state.bag.crops.reduce((s, c) => s + c.qty, 0)})`}
              active={subTab === 'bag'}
              tone="success"
              onClick={() => setSubTab('bag')}
            />
            <AsciiBtn
              label={`6:Bách Khoa & Prestige (P${state.prestige})`}
              active={subTab === 'codex'}
              tone="warning"
              onClick={() => setSubTab('codex')}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <AsciiBtn
              label="Trồng nhanh ROI"
              tone="primary"
              disabled={busy}
              onClick={() => void dispatchAction({ kind: 'quickPlan' })}
            />
            <AsciiBtn
              label="Tưới hết"
              tone="info"
              disabled={busy || counts.thirsty === 0}
              onClick={() => void dispatchAction({ kind: 'waterAll' })}
            />
            <AsciiBtn
              label="Thu hết"
              tone="success"
              disabled={busy || counts.ready === 0}
              onClick={() => void dispatchAction({ kind: 'harvestAll' })}
            />
            <AsciiBtn
              label="Trị sâu hết"
              tone="warning"
              disabled={busy || counts.pest === 0}
              onClick={() => void dispatchAction({ kind: 'sprayPestAll' })}
            />
            <AsciiBtn
              label={`Bán hết (+${formatCompactCoins(bagSummary.net)}c)`}
              tone="success"
              disabled={busy || state.bag.crops.length === 0}
              onClick={() => void dispatchAction({ kind: 'sellAll' })}
            />
          </div>
        </div>

        {/* Status Console Line */}
        <div
          className={`border px-2 py-1 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 ${
            statusOk
              ? 'border-success/50 bg-success/5 text-success'
              : 'border-error/50 bg-error/5 text-error'
          }`}
        >
          <span>{statusLog}</span>
          <span className="text-base-content/60">
            Dự báo:{' '}
            {liveSeason.forecast
              .map((win) => win.map((ev) => EVENT_NAMES_VI[ev.id]).join('+'))
              .join(' -> ')}
          </span>
        </div>

        {(urgentThirstyCount > 0 || readySeedJobsCount > 0 || counts.pest > 0) && (
          <div className="border border-warning/60 bg-warning/10 px-2 py-1 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-warning">
              [CẢNH BÁO]{' '}
              {[
                urgentThirstyCount > 0 ? `${urgentThirstyCount} ô sắp héo (<2h chưa tưới!)` : null,
                readySeedJobsCount > 0 ? `${readySeedJobsCount} khay Máy Tạo Hạt đã xong 24h` : null,
                counts.pest > 0 ? `${counts.pest} cây bị sâu (-50% giá)` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <div className="flex flex-wrap gap-1">
              {urgentThirstyCount > 0 && (
                <AsciiBtn
                  label="Tưới ngay"
                  tone="info"
                  disabled={busy}
                  onClick={() => void dispatchAction({ kind: 'waterAll' })}
                />
              )}
              {readySeedJobsCount > 0 && (
                <AsciiBtn
                  label={`Nhận ${readySeedJobsCount} khay hạt`}
                  tone="success"
                  disabled={busy}
                  onClick={() => void dispatchAction({ kind: 'collectSeedMaker' })}
                />
              )}
              {counts.pest > 0 && (
                <AsciiBtn
                  label="Trị sâu hết"
                  tone="warning"
                  disabled={busy}
                  onClick={() => void dispatchAction({ kind: 'sprayPestAll' })}
                />
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 1: MAIN 3x3 GARDEN + FRUIT TREES ==================== */}
        {subTab === 'garden' && (
          <div className="space-y-3">
            {/* Garden Tab Switcher & Seed Selector Strip */}
            <div className="border border-base-300 bg-base-200/30 p-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-base-content/70 mr-1">KHU VƯỜN:</span>
                  {Array.from({ length: state.tabs }, (_, tIdx) => (
                    <AsciiBtn
                      key={tIdx}
                      label={`Tab #${tIdx + 1} (${state.unlockedPatches[tIdx] ?? 1}/9)`}
                      active={activeGardenTab === tIdx}
                      onClick={() => {
                        setActiveGardenTab(tIdx);
                        setSelectedTreeSlot(null);
                        setSelectedCropSlot(tIdx * CROPS_PER_TAB);
                      }}
                    />
                  ))}
                  {state.tabs < MAX_TABS && (
                    <AsciiBtn
                      label={`+Mở Tab (${formatCompactCoins(nextTabPrice())}c)`}
                      tone="warning"
                      disabled={busy || state.coins < nextTabPrice()}
                      onClick={() => void dispatchAction({ kind: 'buyTab' })}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {openPatchesInTab < CROP_PATCHES_PER_TAB && (
                    <AsciiBtn
                      label={`+Mở mảnh 3x3 #${openPatchesInTab + 1} (${formatCompactCoins(nextPatchPrice(openPatchesInTab))}c)`}
                      tone="warning"
                      disabled={busy || state.coins < nextPatchPrice(openPatchesInTab)}
                      onClick={() => void dispatchAction({ kind: 'buyPatch', tab: activeGardenTab })}
                    />
                  )}
                  <AsciiBtn
                    label="Cải tạo toàn bộ đất"
                    disabled={busy}
                    onClick={() => void dispatchAction({ kind: 'renovateSoil' })}
                  />
                  {counts.dead > 0 && (
                    <AsciiBtn
                      label={`Dọn ${counts.dead} cây chết`}
                      tone="error"
                      disabled={busy}
                      onClick={() => void dispatchAction({ kind: 'uprootBulk', deadOnly: true })}
                    />
                  )}
                </div>
              </div>

              {/* Owned Seed Strip (Normal + Seed Maker Mutated Seeds) */}
              <div className="space-y-1.5 pt-1 border-t border-base-300/60">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-base-content/70 mr-1">HẠT ĐANG CÓ:</span>
                  {ownedSeeds.length === 0 && ownedMutatedSeeds.length === 0 ? (
                    <span className="text-warning">
                      [ Túi hạt trống — sang Tab 4:Chợ để mua hoặc ép hạt ở Máy Tạo Hạt ]
                    </span>
                  ) : (
                    ownedSeeds.map(([sId, qty]) => (
                      <AsciiBtn
                        key={sId}
                        label={`${itemNameVi(sId, state.hybrids, true)} x${qty}`}
                        active={activeSeed === sId && activeSeedEffects.length === 0}
                        onClick={() => {
                          setActiveSeed(sId);
                          setActiveSeedEffects([]);
                        }}
                      />
                    ))
                  )}
                  {(ownedSeeds.length > 0 || ownedMutatedSeeds.length > 0) && (
                    <AsciiBtn
                      label={`Gieo hết ${activeSeedLabel}`}
                      tone="primary"
                      disabled={busy || activeSeedQty < 1}
                      onClick={() =>
                        void dispatchAction({
                          kind: 'plantAll',
                          seed: activeSeed,
                          ...(activeSeedEffects.length > 0 ? { seedEffects: activeSeedEffects } : {}),
                        })
                      }
                    />
                  )}
                </div>

                {ownedMutatedSeeds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-secondary font-bold mr-1">HẠT ĐỘT BIẾN:</span>
                    {ownedMutatedSeeds.map((ms, idx) => {
                      const isSel =
                        activeSeed === ms.seed &&
                        activeSeedEffects.length === ms.effects.length &&
                        activeSeedEffects.every((e, i) => e === ms.effects[i]);
                      return (
                        <AsciiBtn
                          key={`mut-${ms.seed}-${ms.effects.join(',')}-${idx}`}
                          label={`${itemNameVi(ms.seed, state.hybrids, true)} [${ms.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}] x${ms.qty}`}
                          tone="secondary"
                          active={isSel}
                          onClick={() => {
                            setActiveSeed(ms.seed);
                            setActiveSeedEffects(ms.effects);
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Grid + Inspector Split */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
              {/* Left 8 cols: 3x3 Crop Patches + Fruit Trees */}
              <div className="xl:col-span-8 space-y-3">
                <div>
                  <div className="text-[11px] font-bold text-primary mb-1">
                    +--- CÁC MẢNH ĐẤT 3x3 (ĐỘC LẬP & CỘNG HƯỞNG TÍN HIỆU 3x3) ---+
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {Array.from({ length: openPatchesInTab }, (_, pIdx) => {
                      const patchStart = tabBaseCropSlot + pIdx * PLOTS_PER_PATCH;
                      return (
                        <div
                          key={pIdx}
                          className="border border-base-300 bg-base-200/30 p-1.5 inline-block"
                        >
                          <div className="text-[10px] text-base-content/75 mb-1 font-bold">
                            {`+-- MẢNH #${pIdx + 1} (Ô ${patchStart + 1}..${patchStart + 9}) --+`}
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {Array.from({ length: PLOTS_PER_PATCH }, (_, cellIdx) => {
                              const absSlot = patchStart + cellIdx;
                              const isSelected = !selectedIsTree && selectedCropSlot === absSlot;
                              const ascii = isCropSlotOpen(state.unlockedPatches, absSlot)
                                ? renderPlotCellAscii(state.plots, absSlot, now, state.hybrids, false)
                                : renderEmptyCellAscii(absSlot + 1, true, false);
                              return (
                                <button
                                  key={absSlot}
                                  type="button"
                                  onClick={() => {
                                    setSelectedTreeSlot(null);
                                    setSelectedCropSlot(absSlot);
                                  }}
                                  className={`font-mono text-[11px] leading-[1.12] whitespace-pre text-left px-0.5 py-0.5 border cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'border-primary bg-primary/10 ring-1 ring-primary/40'
                                      : 'border-transparent hover:border-base-300 hover:bg-base-200/60'
                                  } ${ascii.toneClass}`}
                                >
                                  {ascii.lines.join('\n')}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Fruit Trees Section */}
                <div className="border border-base-300 bg-base-200/20 p-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-secondary">
                      +--- CÂY ĂN QUẢ LÂU NĂM (THU HOẠCH TÁI SINH · KHÔNG TỐN ĐẤT) ---+
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-base-content/70 mr-1">CÂY GIỐNG:</span>
                    {TREES.map((t) => (
                      <AsciiBtn
                        key={t.id}
                        label={`${TREE_NAMES_VI[t.id]} (${formatCompactCoins(t.buy)}c)`}
                        active={activeTreeSapling === t.id}
                        onClick={() => setActiveTreeSapling(t.id)}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {Array.from({ length: FRUIT_PATCHES_PER_TAB }, (_, tpIdx) => (
                      <div key={tpIdx} className="border border-base-300/80 p-1 inline-block">
                        <div className="text-[10px] text-base-content/70 mb-1">
                          {`+-- VƯỜN QUẢ #${tpIdx + 1} --+`}
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {Array.from({ length: PLOTS_PER_PATCH }, (_, cIdx) => {
                            const absTreeSlot = tabBaseTreeSlot + tpIdx * PLOTS_PER_PATCH + cIdx;
                            const isSelected = selectedTreeSlot === absTreeSlot;
                            const ascii = renderTreeCellAscii(
                              state.trees[absTreeSlot] ?? null,
                              absTreeSlot,
                              now,
                            );
                            return (
                              <button
                                key={absTreeSlot}
                                type="button"
                                onClick={() => setSelectedTreeSlot(absTreeSlot)}
                                className={`font-mono text-[11px] leading-[1.12] whitespace-pre text-left px-0.5 py-0.5 border cursor-pointer ${
                                  isSelected
                                    ? 'border-secondary bg-secondary/10 ring-1 ring-secondary/40'
                                    : 'border-transparent hover:border-base-300'
                                } ${ascii.toneClass}`}
                              >
                                {ascii.lines.join('\n')}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right 4 cols: Pure ASCII Selected Slot Inspector */}
              <div className="xl:col-span-4 border border-base-300 bg-base-200/40 p-2 space-y-2 sticky top-2">
                <div className="font-bold text-primary border-b border-base-300 pb-1">
                  {selectedIsTree
                    ? `+==[ SOI CÂY ĂN QUẢ T#${String(selectedTreeSlot + 1).padStart(2, '0')} ]==+`
                    : `+==[ SOI Ô ĐẤT #${String(selectedCropSlot + 1).padStart(2, '0')} ]==+`}
                </div>

                {/* Selected Crop Details */}
                {!selectedIsTree && selectedCropPlot && (() => {
                  const view = plotView(selectedCropPlot, now, state.hybrids, false);
                  const syn = plotSynergyAt(state.plots, selectedCropSlot, 3, state.hybrids);
                  const effs = resolvedCropEffects(selectedCropPlot, now, false);
                  const mult = effectsMultiplier(effs);
                  const estPrice = cropSellPrice(
                    {
                      item: selectedCropPlot.seed,
                      effects: effs,
                      pest: selectedCropPlot.pest,
                      star: 1,
                    },
                    liveSeason,
                    state.hybrids,
                    state.prestige,
                  );
                  const soilPct = state.soil[selectedCropSlot] ?? SOIL_START;
                  return (
                    <div className="space-y-2 text-[11px]">
                      <pre className="bg-base-100 border border-base-300 p-2 leading-relaxed whitespace-pre-wrap">
                        {`Giống   : ${itemNameVi(selectedCropPlot.seed, state.hybrids)} ${view.seed.regrow ? '(Tái thu hoạch)' : '(Nhổ 1 lần)'}\n`}
                        {`Tiến độ : ${renderAsciiProgressBar(view.progress, 12)} ${Math.round(view.progress * 100)}%\n`}
                        {`Trạng   : ${selectedCropPlot.dead ? 'HÉO CHẾT (24h khô)' : !selectedCropPlot.watered ? 'CẦN TƯỚI NƯỚC!' : view.ready ? '*ĐÃ CHÍN - THU NGAY*' : `Còn ${formatAsciiDuration(view.remainingMs)}`}\n`}
                        {`Đất     : ${soilPct}% phì nhiêu | Thu hồi: +${selectedCropPlot.harvests} vụ\n`}
                        {`Sâu/Bệnh: ${selectedCropPlot.pest ? 'BỊ SÂU (-50% giá!)' : selectedCropPlot.diseasedAt ? 'NHIỄM BỆNH!' : 'An toàn'}\n`}
                        {`Đột biến: ${effs.length === 0 ? 'Chưa có' : effs.map((id) => `${EFFECT_NAMES_VI[id]}`).join(', ')}\n`}
                        {`Hệ số   : x${mult.toFixed(1)} => ~${formatCompactCoins(estPrice)}c (`}<StealthText text="1★" />{`)\n`}
                        {`Cộng h. : ${syn.ids.length === 0 ? 'Không' : syn.ids.map((id) => SYNERGY_NAMES_VI[id]).join(' + ')}`}
                      </pre>

                      <div className="flex flex-wrap gap-1">
                        {!selectedCropPlot.watered && !selectedCropPlot.dead && (
                          <AsciiBtn
                            label="Tưới nước (0c)"
                            tone="info"
                            disabled={busy}
                            onClick={() =>
                              void dispatchAction({ kind: 'water', slot: selectedCropSlot, tree: false })
                            }
                          />
                        )}
                        {view.ready && !selectedCropPlot.favorite && (
                          <AsciiBtn
                            label="Thu hoạch!"
                            tone="success"
                            disabled={busy}
                            onClick={() =>
                              void dispatchAction({ kind: 'harvest', slot: selectedCropSlot, tree: false })
                            }
                          />
                        )}
                        {(selectedCropPlot.pest || selectedCropPlot.diseasedAt !== undefined) && (
                          <AsciiBtn
                            label="Trị sâu (100c)"
                            tone="warning"
                            disabled={busy}
                            onClick={() =>
                              void dispatchAction({
                                kind: 'sprayPest',
                                slot: selectedCropSlot,
                                tree: false,
                              })
                            }
                          />
                        )}
                        <AsciiBtn
                          label={selectedCropPlot.favorite ? 'Mở khóa (*)' : 'Khóa (*)'}
                          tone={selectedCropPlot.favorite ? 'warning' : 'default'}
                          disabled={busy}
                          onClick={() =>
                            void dispatchAction({
                              kind: 'toggleFavorite',
                              slot: selectedCropSlot,
                              tree: false,
                            })
                          }
                        />
                        {soilPct < 100 && (
                          <AsciiBtn
                            label={`Cải tạo đất (${soilRenovateCost(soilPct)}c)`}
                            disabled={busy}
                            onClick={() =>
                              void dispatchAction({ kind: 'renovateSoil', slot: selectedCropSlot })
                            }
                          />
                        )}
                        {(state.bag.tools.reclaimer ?? 0) > 0 && !selectedCropPlot.favorite && (
                          <AsciiBtn
                            label="Thu hồi hạt"
                            tone="primary"
                            disabled={busy}
                            onClick={() =>
                              void dispatchAction({ kind: 'reclaimSeed', slot: selectedCropSlot })
                            }
                          />
                        )}
                        <AsciiBtn
                          label="Nhổ bỏ"
                          tone="error"
                          disabled={busy || Boolean(selectedCropPlot.favorite)}
                          onClick={() =>
                            void dispatchAction({ kind: 'uproot', slot: selectedCropSlot, tree: false })
                          }
                        />
                      </div>

                      {/* Apply Fertilizer / Mutation Spray */}
                      <div className="border-t border-base-300 pt-2 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span>Phân bón:</span>
                          <select
                            className="select select-bordered select-xs font-mono text-[11px]"
                            value={activeFertilizer}
                            onChange={(e) => setActiveFertilizer(e.target.value as FertilizerId)}
                          >
                            {FERTILIZERS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {SUPPLY_NAMES_VI[f.id]} (x{state.bag.supplies[f.id] ?? 0})
                              </option>
                            ))}
                          </select>
                          <AsciiBtn
                            label="Bón"
                            disabled={busy || (state.bag.supplies[activeFertilizer] ?? 0) < 1}
                            onClick={() =>
                              void dispatchAction({
                                kind: 'fertilize',
                                slot: selectedCropSlot,
                                tree: false,
                                supply: activeFertilizer,
                              })
                            }
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <span>Xịt gen :</span>
                          <select
                            className="select select-bordered select-xs font-mono text-[11px]"
                            value={activeSpray}
                            onChange={(e) => setActiveSpray(e.target.value as SprayId)}
                          >
                            {SPRAYS.map((s) => (
                              <option key={s.id} value={s.id}>
                                {SUPPLY_NAMES_VI[s.id]} (x{state.bag.supplies[s.id] ?? 0})
                              </option>
                            ))}
                          </select>
                          <AsciiBtn
                            label="Xịt"
                            disabled={busy || (state.bag.supplies[activeSpray] ?? 0) < 1}
                            onClick={() =>
                              void dispatchAction({
                                kind: 'spray',
                                slot: selectedCropSlot,
                                tree: false,
                                supply: activeSpray,
                              })
                            }
                          />
                        </div>
                        {(state.bag.tools.shovel ?? 0) > 0 && (
                          <div className="flex items-center gap-1">
                            <span>Xẻng -&gt; Ô#:</span>
                            <input
                              type="number"
                              min={1}
                              max={state.plots.length}
                              value={moveTargetInput}
                              onChange={(e) => setMoveTargetInput(e.target.value)}
                              className="input input-bordered input-xs w-16 font-mono text-[11px]"
                            />
                            <AsciiBtn
                              label="Di dời"
                              onClick={() =>
                                void dispatchAction({
                                  kind: 'movePlant',
                                  from: selectedCropSlot,
                                  to: Math.max(0, Number.parseInt(moveTargetInput, 10) - 1),
                                  tree: false,
                                })
                              }
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Empty Crop Plot Inspector */}
                {!selectedIsTree && !selectedCropPlot && (
                  <div className="space-y-2 text-[11px]">
                    <pre className="bg-base-100 border border-base-300 p-2 leading-relaxed">
                      {`Ô #${selectedCropSlot + 1}: [TRỐNG]\nĐộ phì đất: ${state.soil[selectedCropSlot] ?? SOIL_START}%\nHạt đang chọn: ${activeSeedLabel} (còn ${activeSeedQty})`}
                    </pre>
                    <div className="flex flex-wrap gap-1">
                      <AsciiBtn
                        label={`Gieo ${activeSeedLabel} vào ô #${selectedCropSlot + 1}`}
                        tone="primary"
                        disabled={busy || activeSeedQty < 1}
                        onClick={() =>
                          void dispatchAction({
                            kind: 'plant',
                            slot: selectedCropSlot,
                            seed: activeSeed,
                            ...(activeSeedEffects.length > 0 ? { seedEffects: activeSeedEffects } : {}),
                          })
                        }
                      />
                      {(state.soil[selectedCropSlot] ?? SOIL_START) < 100 && (
                        <AsciiBtn
                          label="Cải tạo đất"
                          disabled={busy}
                          onClick={() =>
                            void dispatchAction({ kind: 'renovateSoil', slot: selectedCropSlot })
                          }
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Selected Fruit Tree Inspector */}
                {selectedIsTree && (
                  <div className="space-y-2 text-[11px]">
                    {selectedTreePlot ? (() => {
                      const def = treeById(selectedTreePlot.tree);
                      const effs = resolvedTreeEffects(selectedTreePlot, now);
                      const ready = selectedTreePlot.watered && !selectedTreePlot.dead && now >= selectedTreePlot.readyAt;
                      const prog = selectedTreePlot.watered
                        ? Math.min(1, Math.max(0, now - selectedTreePlot.plantedAt) / Math.max(1, selectedTreePlot.readyAt - selectedTreePlot.plantedAt))
                        : 0;
                      return (
                        <>
                          <pre className="bg-base-100 border border-base-300 p-2 leading-relaxed whitespace-pre-wrap">
                            {`Cây ăn quả: ${def ? TREE_NAMES_VI[def.id] : selectedTreePlot.tree}\n`}
                            {`Tiến độ   : ${renderAsciiProgressBar(prog, 12)} ${Math.round(prog * 100)}%\n`}
                            {`Trạng thái: ${selectedTreePlot.dead ? 'CHẾT' : !selectedTreePlot.watered ? 'CẦN TƯỚI' : ready ? '*SẴN SÀNG HÁI*' : `Còn ${formatAsciiDuration(Math.max(0, selectedTreePlot.readyAt - now))}`}\n`}
                            {`Đột biến  : ${effs.length === 0 ? 'Chưa có' : effs.map((e) => EFFECT_NAMES_VI[e]).join(', ')}\n`}
                            {`Đã hái    : ${selectedTreePlot.harvests} vụ`}
                          </pre>
                          <div className="flex flex-wrap gap-1">
                            {!selectedTreePlot.watered && !selectedTreePlot.dead && (
                              <AsciiBtn
                                label="Tưới cây (0c)"
                                tone="info"
                                onClick={() =>
                                  void dispatchAction({ kind: 'water', slot: selectedTreeSlot, tree: true })
                                }
                              />
                            )}
                            {ready && !selectedTreePlot.favorite && (
                              <AsciiBtn
                                label="Hái quả"
                                tone="success"
                                onClick={() =>
                                  void dispatchAction({ kind: 'harvest', slot: selectedTreeSlot, tree: true })
                                }
                              />
                            )}
                            <AsciiBtn
                              label={selectedTreePlot.favorite ? 'Mở khóa (*)' : 'Khóa (*)'}
                              onClick={() =>
                                void dispatchAction({ kind: 'toggleFavorite', slot: selectedTreeSlot, tree: true })
                              }
                            />
                            <AsciiBtn
                              label="Đốn cây"
                              tone="error"
                              disabled={Boolean(selectedTreePlot.favorite)}
                              onClick={() =>
                                void dispatchAction({ kind: 'uproot', slot: selectedTreeSlot, tree: true })
                              }
                            />
                          </div>
                        </>
                      );
                    })() : (
                      <>
                        <pre className="bg-base-100 border border-base-300 p-2 leading-relaxed">
                          {`Ô cây T#${selectedTreeSlot + 1}: [TRỐNG]\nCây giống: ${TREE_NAMES_VI[activeTreeSapling]} (${treeById(activeTreeSapling)?.buy ?? 0}c)`}
                        </pre>
                        <AsciiBtn
                          label={`Trồng ${TREE_NAMES_VI[activeTreeSapling]} (-${treeById(activeTreeSapling)?.buy ?? 0}c)`}
                          tone="primary"
                          disabled={busy || state.coins < (treeById(activeTreeSapling)?.buy ?? 999999)}
                          onClick={() =>
                            void dispatchAction({
                              kind: 'plantTree',
                              slot: selectedTreeSlot,
                              tree: activeTreeSapling,
                            })
                          }
                        />
                      </>
                    )}
                  </div>
                )}

                {/* Owned Rare Tools Readout */}
                <div className="border-t border-base-300 pt-2 text-[11px] text-base-content/75">
                  Công cụ hiếm:{' '}
                  {TOOLS.map((t) => `${TOOL_NAMES_VI[t.id]}: ${state.bag.tools[t.id] ?? 0}`).join(' | ')}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: GREENHOUSE (9x9 = 81 SLOTS) ==================== */}
        {subTab === 'greenhouse' && (
          <div className="space-y-3">
            <pre className="border border-base-300 bg-base-200/50 p-2 leading-relaxed whitespace-pre-wrap">
              {`+--- NHÀ KÍNH CÔNG NGHỆ CAO (CẤP ${state.greenhouseLevel}/3 :: ${ghCapacity}/81 Ô) ---+\n`}
              {`| * Tự động tưới nước 100% lúc gieo · Giảm 15% thời gian sinh trưởng   |\n`}
              {`| * Miễn nhiễm sâu bệnh · Chặn tuyệt đối Đột biến xấu (Cháy/Héo/Nhợt)  |\n`}
              {`| * Bảo đảm 100% đột biến THƯỢNG HẠNG (H :: x3 giá bán) mỗi lần thu!  |\n`}
              {`+-----------------------------------------------------------------------+`}
            </pre>

            <div className="flex flex-wrap items-center gap-2 border border-base-300 p-2 bg-base-200/30">
              {state.greenhouseLevel < GREENHOUSE_PRICES.length ? (
                <AsciiBtn
                  label={`Mở/Nâng Nhà kính Cấp ${state.greenhouseLevel + 1} (${formatCompactCoins(GREENHOUSE_PRICES[state.greenhouseLevel]!)}c -> ${greenhouseCapacity(state.greenhouseLevel + 1)} ô)`}
                  tone="warning"
                  disabled={busy || state.coins < GREENHOUSE_PRICES[state.greenhouseLevel]!}
                  onClick={() => void dispatchAction({ kind: 'buyGreenhouse' })}
                />
              ) : (
                <span className="text-success font-bold">[ ĐÃ ĐẠT NHÀ KÍNH TỐI ĐA 81 Ô ]</span>
              )}
              {ghCapacity > 0 && (
                <>
                  <AsciiBtn
                    label={`Phủ kín ${activeSeedLabel}`}
                    tone="primary"
                    disabled={busy || activeSeedQty < 1}
                    onClick={() =>
                      void dispatchAction({
                        kind: 'plantAllGreenhouse',
                        seed: activeSeed,
                        ...(activeSeedEffects.length > 0 ? { seedEffects: activeSeedEffects } : {}),
                      })
                    }
                  />
                  <AsciiBtn
                    label="Thu hết Nhà kính"
                    tone="success"
                    disabled={busy}
                    onClick={() => void dispatchAction({ kind: 'harvestAllGreenhouse' })}
                  />
                </>
              )}
            </div>

            {ghCapacity > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-base-content/70 mr-1">HẠT GIỐNG:</span>
                  {ownedSeeds.map(([sId, qty]) => (
                    <AsciiBtn
                      key={sId}
                      label={`${itemNameVi(sId, state.hybrids, true)} x${qty}`}
                      active={activeSeed === sId && activeSeedEffects.length === 0}
                      onClick={() => {
                        setActiveSeed(sId);
                        setActiveSeedEffects([]);
                      }}
                    />
                  ))}
                  {ownedMutatedSeeds.map((ms, idx) => {
                    const isSel =
                      activeSeed === ms.seed &&
                      activeSeedEffects.length === ms.effects.length &&
                      activeSeedEffects.every((e, i) => e === ms.effects[i]);
                    return (
                      <AsciiBtn
                        key={`gh-mut-${ms.seed}-${ms.effects.join(',')}-${idx}`}
                        label={`${itemNameVi(ms.seed, state.hybrids, true)} [${ms.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}] x${ms.qty}`}
                        tone="secondary"
                        active={isSel}
                        onClick={() => {
                          setActiveSeed(ms.seed);
                          setActiveSeedEffects(ms.effects);
                        }}
                      />
                    );
                  })}
                </div>

                <div className="overflow-x-auto border border-base-300 p-2 bg-base-200/20">
                  <div className="grid grid-cols-3 sm:grid-cols-9 gap-1 w-max">
                    {Array.from({ length: ghCapacity }, (_, slot) => {
                      const isSel = selectedGhSlot === slot;
                      const ascii = renderPlotCellAscii(
                        state.greenhousePlots,
                        slot,
                        now,
                        state.hybrids,
                        true,
                      );
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedGhSlot(slot)}
                          className={`font-mono text-[10px] leading-[1.12] whitespace-pre text-left p-0.5 border cursor-pointer ${
                            isSel ? 'border-info bg-info/10' : 'border-transparent hover:border-base-300'
                          } ${ascii.toneClass}`}
                        >
                          {ascii.lines.join('\n')}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Greenhouse Controls */}
                <div className="border border-base-300 p-2 bg-base-200/30 flex flex-wrap items-center gap-2">
                  <span className="font-bold text-info">Ô Nhà kính K#{selectedGhSlot + 1}:</span>
                  {state.greenhousePlots[selectedGhSlot] ? (
                    <>
                      <span>
                        {itemNameVi(state.greenhousePlots[selectedGhSlot]!.seed, state.hybrids)} ·{' '}
                        {now >= state.greenhousePlots[selectedGhSlot]!.readyAt
                          ? 'CHÍN'
                          : formatAsciiDuration(state.greenhousePlots[selectedGhSlot]!.readyAt - now)}
                      </span>
                      {now >= state.greenhousePlots[selectedGhSlot]!.readyAt && (
                        <AsciiBtn
                          label="Thu Nhà kính"
                          tone="success"
                          onClick={() =>
                            void dispatchAction({ kind: 'harvestGreenhouse', slot: selectedGhSlot })
                          }
                        />
                      )}
                      <AsciiBtn
                        label="Nhổ bỏ"
                        tone="error"
                        onClick={() =>
                          void dispatchAction({ kind: 'uprootGreenhouse', slot: selectedGhSlot })
                        }
                      />
                    </>
                  ) : (
                    <AsciiBtn
                      label={`Gieo ${activeSeedLabel} vào K#${selectedGhSlot + 1}`}
                      tone="primary"
                      disabled={busy || activeSeedQty < 1}
                      onClick={() =>
                        void dispatchAction({
                          kind: 'plantGreenhouse',
                          slot: selectedGhSlot,
                          seed: activeSeed,
                          ...(activeSeedEffects.length > 0 ? { seedEffects: activeSeedEffects } : {}),
                        })
                      }
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: NURSERY HYBRID BREEDING ==================== */}
        {subTab === 'nursery' && (
          <div className="space-y-3">
            <pre className="border border-base-300 bg-base-200/50 p-2 leading-relaxed whitespace-pre-wrap">
              {`+--- VƯỜN ƯƠM LAI TẠO & GHÉP GEN (Tối đa ${MAX_HYBRIDS} giống lai) ---+\n`}
              {`| Chọn ${MIN_BREED_PARENTS}..${MAX_BREED_PARENTS} hạt/quả bố mẹ -> Lai giống mới (Siêu Lai / Thường / Đểu) |\n`}
              {`| Gen Lai (Splice): +${state.spliceBonus}/${SPLICE_MAX_BONUS}%  |  Phí lai (${nurseryParents.length} bố mẹ): ${nurseryParents.length >= MIN_BREED_PARENTS ? `${formatCompactCoins(hybridBreedCost(nurseryParents.length))}c` : 'Chọn đủ 2+'}  |\n`}
              {`| Xác suất: [Siêu Lai ${(breedOdds.elite * 100).toFixed(1)}%] · [Thường ${(breedOdds.normal * 100).toFixed(1)}%] · [Cây Đểu ${(breedOdds.dud * 100).toFixed(1)}%] |\n`}
              {`+--------------------------------------------------------------------+`}
            </pre>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Parent Selection */}
              <div className="border border-base-300 p-2 space-y-2 bg-base-200/20">
                <div className="font-bold text-primary">
                  +--- CHỌN BỐ MẸ ({nurseryParents.length}/{MAX_BREED_PARENTS}) ---+
                </div>
                <div className="flex flex-wrap gap-1 min-h-8 border border-base-300 p-1.5 bg-base-100">
                  {nurseryParents.length === 0 ? (
                    <span className="text-base-content/50">[ Chưa chọn giống bố mẹ ]</span>
                  ) : (
                    nurseryParents.map((p, idx) => (
                      <AsciiBtn
                        key={`${p}-${idx}`}
                        label={`${itemNameVi(p, state.hybrids, true)} (x)`}
                        active
                        onClick={() =>
                          setNurseryParents((prev) => prev.filter((_, i) => i !== idx))
                        }
                      />
                    ))
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  <AsciiBtn
                    label={`Lai tạo ngay (${nurseryParents.length >= MIN_BREED_PARENTS ? `${formatCompactCoins(hybridBreedCost(nurseryParents.length))}c` : 'cần 2+'})`}
                    tone="primary"
                    disabled={
                      busy ||
                      nurseryParents.length < MIN_BREED_PARENTS ||
                      state.coins < hybridBreedCost(nurseryParents.length)
                    }
                    onClick={() => {
                      void dispatchAction({ kind: 'breedHybrid', parents: nurseryParents });
                      setNurseryParents([]);
                    }}
                  />
                  <AsciiBtn label="Xóa lựa chọn" onClick={() => setNurseryParents([])} />
                </div>

                <div className="border-t border-base-300 pt-2">
                  <div className="text-[11px] text-base-content/75 mb-1">
                    Kho nguyên liệu (hạt hoặc quả trong túi):
                  </div>
                  <div className="flex flex-wrap gap-1 max-h-48 overflow-y-auto">
                    {nurseryCandidates.map(([itemId, totalQty]) => (
                      <div key={itemId} className="inline-flex items-center gap-0.5">
                        <AsciiBtn
                          label={`+${itemNameVi(itemId, state.hybrids, true)}(${totalQty})`}
                          disabled={nurseryParents.length >= MAX_BREED_PARENTS}
                          onClick={() =>
                            setNurseryParents((prev) =>
                              prev.length < MAX_BREED_PARENTS ? [...prev, itemId] : prev,
                            )
                          }
                        />
                        {state.bag.crops.filter((c) => c.item === itemId).reduce((s, c) => s + c.qty, 0) >= 2 &&
                          state.spliceBonus < SPLICE_MAX_BONUS && (
                            <AsciiBtn
                              label="Ghép+1%"
                              tone="info"
                              onClick={() => void dispatchAction({ kind: 'spliceCrops', item: itemId })}
                            />
                          )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Created Hybrid Encyclopedia */}
              <div className="border border-base-300 p-2 space-y-2 bg-base-200/20">
                <div className="font-bold text-secondary">
                  +--- GIỐNG LAI ĐÃ TẠO ({state.hybrids.length}/{MAX_HYBRIDS}) ---+
                </div>
                {state.hybrids.length === 0 ? (
                  <div className="text-base-content/55 p-2 border border-base-300 bg-base-100">
                    [ Chưa có giống lai nào. Cần ít nhất 50,000c để bắt đầu lai tạo! ]
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-80 overflow-y-auto">
                    {state.hybrids.map((h) => (
                      <div key={h.id} className="border border-base-300 bg-base-100 p-1.5 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span
                            className={`font-bold ${
                              h.tier === 'elite'
                                ? 'text-warning'
                                : h.tier === 'dud'
                                  ? 'text-error'
                                  : 'text-info'
                            }`}
                          >
                            [{h.art[3]}] {h.name} ({h.tier.toUpperCase()}) · Hạt: {state.bag.seeds[h.id] ?? 0}
                          </span>
                          <AsciiBtn
                            label="Đổi tên"
                            onClick={() => {
                              setRenameHybridId(h.id);
                              setRenameHybridDraft(h.name);
                            }}
                          />
                        </div>
                        <div className="text-[10px] text-base-content/75">
                          Giá gốc: {formatCompactCoins(h.sell)}c · TG: {formatAsciiDuration(h.growMs)} ·{' '}
                          {h.regrow ? 'Tái thu' : '1 vụ'}
                          {h.bonusEffect ? ` · Gen cố định: ${EFFECT_NAMES_VI[h.bonusEffect]}` : ''}
                        </div>
                        {renameHybridId === h.id && (
                          <div className="flex items-center gap-1 pt-1">
                            <input
                              type="text"
                              value={renameHybridDraft}
                              maxLength={24}
                              onChange={(e) => setRenameHybridDraft(e.target.value)}
                              className="input input-bordered input-xs font-mono text-[11px] flex-1"
                            />
                            <AsciiBtn
                              label="Lưu"
                              tone="success"
                              onClick={() => {
                                void dispatchAction({
                                  kind: 'renameHybrid',
                                  id: h.id,
                                  name: renameHybridDraft,
                                });
                                setRenameHybridId(null);
                              }}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Seed Maker (Máy Tạo Hạt Giống 24h IRL · Giữ Đột Biến) */}
            <div className="border border-secondary/50 bg-base-200/30 p-2.5 space-y-2">
              <pre className="text-[11px] text-secondary font-bold leading-relaxed whitespace-pre-wrap">
                {`+--- MÁY TẠO HẠT GIỐNG (SEED MAKER · +${SEED_MAKER_YIELD} hạt/quả · 24h IRL) ---+\n`}
                {`| Ủ cây thu hoạch trong 24h ngoài đời thực -> Trích xuất +${SEED_MAKER_YIELD} hạt GIỮ NGUYÊN toàn bộ Đột biến! |`}
              </pre>

              <div className="border border-info/50 bg-base-100 p-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-info">
                    HÀNG ĐỢI MÁY TẠO HẠT ({seedMakerJobs.length}/{SEED_MAKER_MAX_JOBS} khay · xong {readySeedJobsCount}) · Xúc tác 24h: {state.bag.supplies.seedCatalyst ?? 0} ({catalystUsedToday ? 'Đã dùng hôm nay' : '1 lượt/ngày'})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <AsciiBtn
                      label={`+1 Xúc tác (${formatCompactCoins(SEED_CATALYST_PRICE)}c)`}
                      tone="warning"
                      disabled={busy || state.coins < SEED_CATALYST_PRICE}
                      onClick={() => void dispatchAction({ kind: 'buySupply', supply: 'seedCatalyst', qty: 1 })}
                    />
                    {readySeedJobsCount > 0 && (
                      <AsciiBtn
                        label={`Nhận tất cả đã xong (${readySeedJobsCount} khay)`}
                        tone="success"
                        disabled={busy}
                        onClick={() => void dispatchAction({ kind: 'collectSeedMaker' })}
                      />
                    )}
                  </div>
                </div>
                {seedMakerJobs.length === 0 ? (
                  <div className="border border-dashed border-base-300 bg-base-200/30 p-2 text-[11px] text-base-content/65">
                    [ Hàng đợi trống (0/{SEED_MAKER_MAX_JOBS} khay). Chọn nông sản bên dưới hoặc ở Tab 5 để đưa vào ủ 24h IRL! ]
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-base-300">
                    <table className="table table-xs font-mono w-full">
                      <thead>
                        <tr className="border-b border-base-300 bg-base-200/50 text-[10px]">
                          <th>Hạt đầu ra</th>
                          <th>Đột biến giữ lại</th>
                          <th>Tiến độ (24h IRL)</th>
                          <th className="text-right">Thu hoạch</th>
                        </tr>
                      </thead>
                      <tbody>
                        {seedMakerJobs.map((job) => {
                          const totalMs = Math.max(1, job.readyAt - job.startedAt);
                          const pct = Math.min(1, Math.max(0, (now - job.startedAt) / totalMs));
                          const remainMs = Math.max(0, job.readyAt - now);
                          const ready = now >= job.readyAt;
                          return (
                            <tr key={job.id} className="border-b border-base-300/40">
                              <td className="font-semibold">
                                +{job.seedQty} {itemNameVi(job.seed, state.hybrids)}
                              </td>
                              <td className="text-[10px] text-secondary">
                                {job.effects.length > 0
                                  ? job.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')
                                  : 'Hạt thường'}
                              </td>
                              <td className="text-[10px]">
                                <span className={ready ? 'text-success font-bold' : 'text-info'}>
                                  {renderAsciiProgressBar(pct, 10)} {ready ? '*XONG 24h*' : `còn ${formatAsciiDuration(remainMs)}`}
                                </span>
                              </td>
                              <td className="text-right">
                                <div className="inline-flex gap-1">
                                  {!ready && (
                                    <AsciiBtn
                                      label={catalystUsedToday ? 'Hết lượt/ngày' : 'Tăng tốc -50%'}
                                      tone={catalystUsedToday ? 'default' : 'warning'}
                                      disabled={busy || catalystUsedToday || (state.bag.supplies.seedCatalyst ?? 0) < 1}
                                      onClick={() =>
                                        void dispatchAction({ kind: 'accelerateSeedMaker', jobId: job.id })
                                      }
                                    />
                                  )}
                                  <AsciiBtn
                                    label={ready ? 'Nhận hạt' : 'Đang ủ'}
                                    tone={ready ? 'success' : 'default'}
                                    disabled={busy || !ready}
                                    onClick={() =>
                                      void dispatchAction({ kind: 'collectSeedMaker', jobId: job.id })
                                    }
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {seedMakerStacks.length === 0 ? (
                <div className="border border-base-300 bg-base-100 p-2 text-base-content/60">
                  [ Chưa có nông sản trồng từ hạt trong túi. Thu hoạch cây chín ở Vườn hoặc Nhà Kính để ép hạt! ]
                </div>
              ) : (
                <div className="overflow-x-auto border border-base-300 bg-base-100">
                  <table className="table table-xs font-mono w-full">
                    <thead>
                      <tr className="border-b border-base-300 bg-base-200/50 text-[10px]">
                        <th>Cây đưa vào</th>
                        <th>Đột biến giữ lại trên hạt mới</th>
                        <th className="text-right">Hệ số</th>
                        <th className="text-right">Giá/quả</th>
                        <th className="text-right">SL có</th>
                        <th className="text-right">Đưa vào máy (24h)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {seedMakerStacks.map(({ stack, index }) => {
                        const effMult = effectsMultiplier(stack.effects);
                        const unitPrice = cropSellPrice(stack, liveSeason, state.hybrids, state.prestige);
                        return (
                        <tr key={`sm-${stack.item}-${stack.star}-${index}`} className="border-b border-base-300/40">
                          <td className="font-semibold">
                            {itemNameVi(stack.item, state.hybrids)} <StealthText text={'★'.repeat(stack.star)} />
                            {stack.pest && <span className="ml-1 text-error">[Sâu]</span>}
                          </td>
                          <td className="text-[10px] text-secondary">
                            {stack.effects.length > 0
                              ? stack.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')
                              : 'Hạt thường'}
                          </td>
                          <td className="text-right text-secondary">x{effMult.toFixed(1)}</td>
                          <td className="text-right text-success">{formatCompactCoins(unitPrice)}c</td>
                          <td className="text-right">{stack.qty}</td>
                          <td className="text-right">
                            <div className="inline-flex gap-1">
                              <AsciiBtn
                                label={`Ủ 1 -> +${SEED_MAKER_YIELD} hạt`}
                                tone="secondary"
                                disabled={busy || seedMakerJobs.length >= SEED_MAKER_MAX_JOBS}
                                onClick={() =>
                                  void dispatchAction({
                                    kind: 'makeSeeds',
                                    item: stack.item as AnySeedId,
                                    star: stack.star,
                                    effects: stack.effects,
                                    ...(stack.pest ? { pest: true } : {}),
                                    qty: 1,
                                  })
                                }
                              />
                              {stack.qty > 1 && (
                                <AsciiBtn
                                  label={`Ủ ${stack.qty} -> +${stack.qty * SEED_MAKER_YIELD}`}
                                  tone="primary"
                                  disabled={busy || seedMakerJobs.length >= SEED_MAKER_MAX_JOBS}
                                  onClick={() =>
                                    void dispatchAction({
                                      kind: 'makeSeeds',
                                      item: stack.item as AnySeedId,
                                      star: stack.star,
                                      effects: stack.effects,
                                      ...(stack.pest ? { pest: true } : {}),
                                      qty: stack.qty,
                                    })
                                  }
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {ownedMutatedSeeds.length > 0 && (
                <div className="border-t border-base-300 pt-2 flex flex-wrap items-center gap-1">
                  <span className="text-[11px] text-secondary font-bold mr-1">
                    HẠT ĐỘT BIẾN ĐÃ ÉP ({ownedMutatedSeeds.reduce((s, e) => s + e.qty, 0)}):
                  </span>
                  {ownedMutatedSeeds.map((ms, idx) => (
                    <AsciiBtn
                      key={`sm-bag-${ms.seed}-${ms.effects.join(',')}-${idx}`}
                      label={`${itemNameVi(ms.seed, state.hybrids, true)} [${ms.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}] x${ms.qty} -> Chọn gieo`}
                      tone="secondary"
                      onClick={() => {
                        setActiveSeed(ms.seed);
                        setActiveSeedEffects(ms.effects);
                        setSubTab('garden');
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: SHOP, SUPPLIES, TOOLS & PRESTIGE ==================== */}
        {subTab === 'shop' && (
          <div className="space-y-3">
            {/* Prestige & Rare Tools */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="border border-base-300 bg-base-200/30 p-2 space-y-1.5">
                <div className="font-bold text-warning">
                  +--- PRESTIGE THẦN THOẠI (HIỆN TẠI: P{state.prestige}/5) ---+
                </div>
                <p className="text-[11px] text-base-content/80">
                  Mỗi cấp Prestige mở khóa nhóm hạt giống Thần thoại siêu giá trị trong Chợ.
                </p>
                {nextPrestigeCost !== undefined ? (
                  <AsciiBtn
                    label={`Thăng cấp P${state.prestige + 1} (${formatCompactCoins(nextPrestigeCost)}c)`}
                    tone="warning"
                    disabled={busy || state.coins < nextPrestigeCost}
                    onClick={() => void dispatchAction({ kind: 'upgradePrestige' })}
                  />
                ) : (
                  <span className="text-success font-bold">[ ĐÃ MỞ KHÓA TOÀN BỘ P5 ]</span>
                )}
                <div className="text-[10px] text-base-content/70">
                  Mở ở cấp kế: {PRESTIGE_SHOP.filter((p) => p.tier === state.prestige + 1).map((p) => SEED_NAMES_VI[p.seed]).join(', ') || 'Không có'}
                </div>
              </div>

              <div className="border border-base-300 bg-base-200/30 p-2 space-y-1.5">
                <div className="font-bold text-info">
                  +--- CÔNG CỤ HIẾM ĐỢT NÀY (ĐỔI SAU {formatAsciiDuration(restockRem)}) ---+
                </div>
                {liveSeason.shopTools.length === 0 ? (
                  <div className="text-base-content/60">
                    [ Chuyến hàng này chưa có công cụ hiếm (15% mỗi 5 phút). ]
                  </div>
                ) : (
                  liveSeason.shopTools.map((toolOffer) => {
                    const left = state.shopStock[toolOffer.tool] ?? toolOffer.stock;
                    return (
                      <div key={toolOffer.tool} className="flex items-center justify-between gap-2">
                        <span>
                          {TOOL_NAMES_VI[toolOffer.tool]} · {formatCompactCoins(toolOffer.price)}c · Kho:{' '}
                          {left}
                        </span>
                        <AsciiBtn
                          label="Mua x1"
                          tone="info"
                          disabled={busy || left < 1 || state.coins < toolOffer.price}
                          onClick={() =>
                            void dispatchAction({ kind: 'buyTool', tool: toolOffer.tool, qty: 1 })
                          }
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Supplies: Fertilizers & Sprays */}
            <div className="border border-base-300 bg-base-200/20 p-2 space-y-2">
              <div className="font-bold text-primary">+--- PHÂN BÓN & BÌNH XỊT ĐỘT BIẾN ---+</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] font-bold mb-1">PHÂN BÓN TĂNG TỐC:</div>
                  {FERTILIZERS.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between border-b border-base-300/60 py-1 text-[11px]"
                    >
                      <span>
                        {SUPPLY_NAMES_VI[f.id]} (TG x{f.growMultiplier}, {f.harvests} vụ) ·{' '}
                        {f.price}c · Có: {state.bag.supplies[f.id] ?? 0}
                      </span>
                      <div className="flex gap-1">
                        <AsciiBtn
                          label="+1"
                          onClick={() => void dispatchAction({ kind: 'buySupply', supply: f.id, qty: 1 })}
                        />
                        <AsciiBtn
                          label="+5"
                          onClick={() => void dispatchAction({ kind: 'buySupply', supply: f.id, qty: 5 })}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="text-[10px] font-bold mb-1">BÌNH XỊT KÍCH ĐỘT BIẾN (+5% tỉ lệ nền):</div>
                  {SPRAYS.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between border-b border-base-300/60 py-1 text-[11px]"
                    >
                      <span>
                        {SUPPLY_NAMES_VI[s.id]} ({s.effects.map((e) => EFFECT_NAMES_VI[e]).join('/')}) ·{' '}
                        {formatCompactCoins(s.price)}c · Có: {state.bag.supplies[s.id] ?? 0}
                      </span>
                      <AsciiBtn
                        label="+1"
                        tone="warning"
                        onClick={() => void dispatchAction({ kind: 'buySupply', supply: s.id, qty: 1 })}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* P2P Mutated Seed Market (Chợ Hạt Đột Biến P2P) */}
            <div className="border border-secondary/50 bg-base-200/30 p-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-secondary">
                  +--- CHỢ HẠT ĐỘT BIẾN P2P (PHÍ SÀN 5% · TỪ MÁY TẠO HẠT) ---+
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span>Giá rao (c/hạt):</span>
                  <input
                    type="number"
                    min={100}
                    step={1000}
                    value={p2pUnitPrice}
                    onChange={(e) => setP2pUnitPrice(e.target.value)}
                    className="input input-xs input-bordered font-mono w-28 bg-base-100"
                  />
                  <AsciiBtn label="Làm mới" tone="info" disabled={busy} onClick={() => void refreshMarket()} />
                </div>
              </div>

              {ownedMutatedSeeds.length > 0 && (
                <div className="border border-base-300 bg-base-100 p-2 space-y-1">
                  <div className="text-[10px] font-bold text-secondary">HẠT ĐỘT BIẾN TRONG TÚI (CHỌN RAO BÁN):</div>
                  <div className="flex flex-wrap gap-1">
                    {ownedMutatedSeeds.map((ms, idx) => (
                      <AsciiBtn
                        key={`p2p-sell-${ms.seed}-${ms.effects.join(',')}-${idx}`}
                        label={`Rao 1 ${itemNameVi(ms.seed, state.hybrids, true)} [${ms.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}] (còn ${ms.qty})`}
                        tone="secondary"
                        disabled={busy}
                        onClick={() => void handleListMutatedSeed(ms.seed, ms.effects, 1)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {marketListings.length === 0 ? (
                <div className="border border-base-300 bg-base-100 p-2 text-[11px] text-base-content/60">
                  [ Chưa có hạt đột biến nào đang rao bán trên Chợ P2P. Ép hạt từ Máy Tạo Hạt rồi rao bán tại đây! ]
                </div>
              ) : (
                <div className="overflow-x-auto border border-base-300 bg-base-100">
                  <table className="table table-xs font-mono w-full">
                    <thead>
                      <tr className="border-b border-base-300 bg-base-200/50 text-[10px]">
                        <th>Giống hạt</th>
                        <th>Đột biến</th>
                        <th>Người bán</th>
                        <th className="text-right">SL</th>
                        <th className="text-right">Giá/hạt</th>
                        <th className="text-right">Giao dịch</th>
                      </tr>
                    </thead>
                    <tbody>
                      {marketListings.map((item) => {
                        const isMine = item.sellerOwnerId === state.ownerId;
                        return (
                          <tr key={item.id} className="border-b border-base-300/40">
                            <td className="font-semibold">{itemNameVi(item.seed, state.hybrids)}</td>
                            <td className="text-[10px] text-secondary">
                              {item.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}
                            </td>
                            <td className="text-[10px]">@{item.sellerUsername}</td>
                            <td className="text-right">{item.qty}</td>
                            <td className="text-right text-warning">{formatCompactCoins(item.unitPrice)}c</td>
                            <td className="text-right">
                              {isMine ? (
                                <AsciiBtn
                                  label="Hủy đơn"
                                  tone="error"
                                  disabled={busy}
                                  onClick={() => void handleCancelMutatedListing(item.id)}
                                />
                              ) : (
                                <AsciiBtn
                                  label={`Mua 1 (-${formatCompactCoins(item.unitPrice)}c)`}
                                  tone="success"
                                  disabled={busy || state.coins < item.unitPrice}
                                  onClick={() => void handleBuyMutatedListing(item.id, 1)}
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Seeds Table */}
            <div className="border border-base-300 bg-base-200/20 p-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-primary">
                  +--- CHỢ HẠT GIỐNG ({SEEDS.length} LOẠI) ---+
                </span>
                <div className="flex flex-wrap gap-1">
                  {(['all', 'quick', 'regrow', 'flower', 'prestige'] as const).map((cat) => (
                    <AsciiBtn
                      key={cat}
                      label={
                        cat === 'all'
                          ? 'Tất cả'
                          : cat === 'quick'
                            ? 'Ngắn ngày'
                            : cat === 'regrow'
                              ? 'Tái thu hoạch'
                              : cat === 'flower'
                                ? 'Hoa cộng hưởng'
                                : 'Hiếm & Prestige'
                      }
                      active={shopFilter === cat}
                      onClick={() => setShopFilter(cat)}
                    />
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="table table-xs font-mono w-full">
                  <thead>
                    <tr className="border-b border-base-300 text-[10px]">
                      <th>Hạt giống</th>
                      <th>TG gốc</th>
                      <th className="text-right">Giá mua</th>
                      <th className="text-right">Bán gốc</th>
                      <th className="text-right">Kho phiên</th>
                      <th className="text-right">Đang có</th>
                      <th className="text-right">Mua</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOffers.map(({ seed, buyPrice, sellPrice, stock, inRotation, reqPrestige }) => {
                      const locked = reqPrestige > state.prestige;
                      return (
                        <tr key={seed.id} className="border-b border-base-300/40 hover:bg-base-200/40">
                          <td>
                            [{seed.art[3]}] {SEED_NAMES_VI[seed.id]}{' '}
                            {seed.regrow && <span className="text-info">[Tái]</span>}
                            {seed.rare && <span className="text-warning">[Hiếm]</span>}
                            {reqPrestige > 0 && <span className="text-error">[P{reqPrestige}]</span>}
                          </td>
                          <td>{formatAsciiDuration(seed.growMs)}</td>
                          <td className="text-right">{formatCompactCoins(buyPrice)}c</td>
                          <td className="text-right text-success">{formatCompactCoins(sellPrice)}c</td>
                          <td className="text-right">{inRotation ? stock : '-'}</td>
                          <td className="text-right">{state.bag.seeds[seed.id] ?? 0}</td>
                          <td className="text-right">
                            {locked ? (
                              <span className="text-error">Cần P{reqPrestige}</span>
                            ) : !inRotation || stock <= 0 ? (
                              <span className="text-base-content/45">Hết hàng</span>
                            ) : (
                              <div className="inline-flex gap-1">
                                <AsciiBtn
                                  label="1"
                                  disabled={busy || stock < 1 || state.coins < buyPrice}
                                  onClick={() =>
                                    void dispatchAction({ kind: 'buySeed', seed: seed.id, qty: 1 })
                                  }
                                />
                                {stock >= 5 && (
                                  <AsciiBtn
                                    label="5"
                                    disabled={busy || state.coins < buyPrice * 5}
                                    onClick={() =>
                                      void dispatchAction({ kind: 'buySeed', seed: seed.id, qty: 5 })
                                    }
                                  />
                                )}
                                {stock >= 10 && (
                                  <AsciiBtn
                                    label="10"
                                    disabled={busy || state.coins < buyPrice * 10}
                                    onClick={() =>
                                      void dispatchAction({ kind: 'buySeed', seed: seed.id, qty: 10 })
                                    }
                                  />
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 5: HARVEST BAG & SELL ==================== */}
        {subTab === 'bag' && (
          <div className="space-y-3">
            <pre className="border border-base-300 bg-base-200/50 p-2 leading-relaxed whitespace-pre-wrap">
              {`+--- TÚI NÔNG SẢN & THƯƠNG LÁI (THUẾ CHỢ 10%) ---+\n`}
              {`| Tổng giá trị thô: ${formatCompactCoins(bagSummary.gross)}c | Thuế (10%): ${formatCompactCoins(bagSummary.tax)}c | Thực nhận: +${formatCompactCoins(bagSummary.net)}c |\n`}
              {`+--------------------------------------------------+`}
            </pre>

            <div className="flex flex-wrap gap-2">
              <AsciiBtn
                label={`Bán tất cả (+${formatCompactCoins(bagSummary.net)}c)`}
                tone="success"
                disabled={busy || state.bag.crops.length === 0}
                onClick={() => void dispatchAction({ kind: 'sellAll' })}
              />
              <AsciiBtn
                label="Ủ quả bị sâu -> Phân hữu cơ"
                tone="warning"
                disabled={busy || state.bag.crops.filter((c) => c.pest).reduce((s, c) => s + c.qty, 0) < 2}
                onClick={() => void dispatchAction({ kind: 'compostCrops' })}
              />
              <AsciiBtn
                label={`Hàng đợi Máy Tạo Hạt (${seedMakerJobs.length}/${SEED_MAKER_MAX_JOBS}${readySeedJobsCount > 0 ? ` · xong ${readySeedJobsCount}` : ''})`}
                tone="info"
                onClick={() => setSubTab('nursery')}
              />
              {readySeedJobsCount > 0 && (
                <AsciiBtn
                  label={`Nhận ${readySeedJobsCount} khay hạt đã xong`}
                  tone="success"
                  disabled={busy}
                  onClick={() => void dispatchAction({ kind: 'collectSeedMaker' })}
                />
              )}
            </div>

            {state.bag.crops.length === 0 ? (
              <div className="border border-base-300 p-3 text-base-content/55 bg-base-200/20">
                [ Túi nông sản hiện đang trống. Thu hoạch cây chín để tích trữ hoặc bán! ]
              </div>
            ) : (
              <div className="overflow-x-auto border border-base-300">
                <table className="table table-xs font-mono w-full">
                  <thead>
                    <tr className="border-b border-base-300 bg-base-200/50 text-[10px]">
                      <th>Nông sản</th>
                      <th>Sao</th>
                      <th>Đột biến cộng dồn</th>
                      <th className="text-right">HS Giá</th>
                      <th className="text-right">Đơn giá</th>
                      <th className="text-right">SL</th>
                      <th className="text-right">Bán</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.bag.crops.map((stack, idx) => {
                      const unitPrice = cropSellPrice(stack, liveSeason, state.hybrids, state.prestige);
                      const effMult = effectsMultiplier(stack.effects);
                      return (
                        <tr key={`${stack.item}-${stack.star}-${idx}`} className="border-b border-base-300/40">
                          <td>
                            {itemNameVi(stack.item, state.hybrids)}{' '}
                            {stack.pest && <span className="text-error">[Sâu -50%]</span>}
                          </td>
                          <td className="text-warning"><StealthText text={'★'.repeat(stack.star)} /></td>
                          <td className="text-[10px]">
                            {stack.effects.length === 0
                              ? '-'
                              : stack.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}
                          </td>
                          <td className="text-right text-secondary">x{effMult.toFixed(1)}</td>
                          <td className="text-right text-success">{formatCompactCoins(unitPrice)}c</td>
                          <td className="text-right">{stack.qty}</td>
                          <td className="text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1">
                              {resolveSeed(stack.item as AnySeedId, state.hybrids) && (
                                <AsciiBtn
                                  label={`Ủ +${SEED_MAKER_YIELD} hạt (24h)`}
                                  tone="secondary"
                                  disabled={busy || seedMakerJobs.length >= SEED_MAKER_MAX_JOBS}
                                  onClick={() =>
                                    void dispatchAction({
                                      kind: 'makeSeeds',
                                      item: stack.item as AnySeedId,
                                      star: stack.star,
                                      effects: stack.effects,
                                      ...(stack.pest ? { pest: true } : {}),
                                      qty: 1,
                                    })
                                  }
                                />
                              )}
                              <AsciiBtn
                                label="Bán 1"
                                onClick={() =>
                                  void dispatchAction({
                                    kind: 'sellCrop',
                                    item: stack.item,
                                    star: stack.star,
                                    effects: stack.effects,
                                    qty: 1,
                                  })
                                }
                              />
                              {stack.qty > 1 && (
                                <AsciiBtn
                                  label={`Bán ${stack.qty}`}
                                  tone="success"
                                  onClick={() =>
                                    void dispatchAction({
                                      kind: 'sellCrop',
                                      item: stack.item,
                                      star: stack.star,
                                      effects: stack.effects,
                                      qty: stack.qty,
                                    })
                                  }
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 6: CODEX OF 31 MUTATIONS, WEATHER & PRESTIGE ==================== */}
        {subTab === 'codex' && (
          <div className="space-y-3">
            {/* Prestige Ascension Panel inside Bách Khoa */}
            <div className="border border-warning/60 bg-warning/5 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-warning">
                  +=== HỆ THỐNG PRESTIGE THẦN THOẠI (CẤP HIỆN TẠI: P{state.prestige}/5 · +{state.prestige * 5}% GIÁ BÁN) ===+
                </span>
                {nextPrestigeCost !== undefined ? (
                  <AsciiBtn
                    label={`Nâng lên Prestige P${state.prestige + 1} (${formatCompactCoins(nextPrestigeCost)}c)`}
                    tone="warning"
                    disabled={busy || state.coins < nextPrestigeCost}
                    onClick={() => void dispatchAction({ kind: 'upgradePrestige' })}
                  />
                ) : (
                  <span className="text-success font-bold">[ ĐÃ ĐẠT PRESTIGE TỐI ĐA P5 ]</span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="table table-xs font-mono w-full">
                  <thead>
                    <tr className="border-b border-base-300 text-[10px]">
                      <th>Cấp Prestige</th>
                      <th>Chi phí mở</th>
                      <th>Thưởng vĩnh viễn</th>
                      <th>Hạt giống Thần thoại mở khóa</th>
                      <th className="text-right">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PRESTIGE_UPGRADE_COSTS.map((cost, idx) => {
                      const tier = idx + 1;
                      const unlocked = state.prestige >= tier;
                      const isNext = state.prestige + 1 === tier;
                      const unlockedSeeds = PRESTIGE_SHOP.filter((p) => p.tier === tier).map(
                        (p) => SEED_NAMES_VI[p.seed],
                      );
                      return (
                        <tr
                          key={tier}
                          className={`border-b border-base-300/40 ${
                            isNext ? 'bg-warning/10 font-semibold' : ''
                          }`}
                        >
                          <td className="font-bold text-warning">P{tier}</td>
                          <td>{formatCompactCoins(cost)}c</td>
                          <td className="text-success">+{tier * 5}% giá bán</td>
                          <td>{unlockedSeeds.length > 0 ? unlockedSeeds.join(', ') : 'Ổn định đột biến hiếm'}</td>
                          <td className="text-right">
                            {unlocked ? (
                              <span className="text-success">[ĐÃ MỞ]</span>
                            ) : isNext ? (
                              <AsciiBtn
                                label={`Nâng P${tier}`}
                                tone="warning"
                                disabled={busy || state.coins < cost}
                                onClick={() => void dispatchAction({ kind: 'upgradePrestige' })}
                              />
                            ) : (
                              <span className="text-base-content/50">[Cần P{tier - 1}]</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Daily Quests (Nhiệm Vụ Ngày UTC) */}
            <div className="border border-success/50 bg-base-200/30 p-2.5 space-y-2">
              <div className="font-bold text-success">
                +=== NHIỆM VỤ NGÀY MUTANT GARDEN ({dailyQuests.dayKey} UTC) ===+
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
                {MUTANT_DAILY_QUESTS.map((q) => {
                  const progress =
                    q.id === 'harvest_10'
                      ? dailyQuests.harvested
                      : q.id === 'seed_maker_2'
                        ? dailyQuests.seedMakerQueued
                        : dailyQuests.mutationsGained;
                  const claimed = dailyQuests.claimed.includes(q.id);
                  const done = progress >= q.target;
                  const pct = Math.min(1, progress / q.target);
                  return (
                    <div key={q.id} className="border border-base-300 bg-base-100 p-2 space-y-1.5">
                      <div className="font-bold">{q.titleVi}</div>
                      <div className="text-[10px] text-info">
                        {renderAsciiProgressBar(pct, 10)} {Math.min(progress, q.target)}/{q.target}
                      </div>
                      <div className="text-[10px] text-warning">
                        Thưởng: +{formatCompactCoins(q.rewardCoins)}c
                        {q.rewardSupply && q.rewardQty
                          ? ` + ${q.rewardQty} ${SUPPLY_NAMES_VI[q.rewardSupply]}`
                          : ''}
                      </div>
                      <AsciiBtn
                        label={claimed ? 'Đã nhận thưởng' : done ? 'Nhận thưởng' : 'Chưa xong'}
                        tone={claimed ? 'default' : done ? 'success' : 'default'}
                        disabled={busy || claimed || !done}
                        onClick={() => void dispatchAction({ kind: 'claimMutantQuest', questId: q.id })}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Complete Game Mechanics Codex Grid */}
            <div className="border border-primary/50 bg-base-200/40 p-2.5 space-y-2">
              <div className="font-bold text-primary">
                +=== BÁCH KHOA TOÀN THƯ CƠ CHẾ GAME MUTANT GARDEN (CẬP NHẬT ĐẦY ĐỦ) ===+
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                <div className="border border-base-300 bg-base-100 p-2 space-y-1">
                  <div className="font-bold text-info">[1] CHU KỲ NGÀY/ĐÊM, KHÁT &amp; SÂU BỆNH</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-base-content/85">
                    <li><strong>Chu kỳ 20 phút (4 pha)</strong>: <StealthText text="Ngày (7p · 1.0x) → Chạng vạng (3p · 0.9x TG) → Đêm (7p · 1.15x TG) → Bình minh (3p · 0.85x TG)." /> Chợ đổi sóng mỗi <strong>5 phút</strong>.</li>
                    <li><strong>Tưới nước &amp; Khát 24h</strong>: Gieo hạt xong phải tưới mới bắt đầu lớn (-15% TG &amp; +Ướt <code>~</code> x2). Quá <strong>24h</strong> chưa tưới sẽ chết héo.</li>
                    <li><strong>Sâu bệnh (chu kỳ 6 phút)</strong>: 4%/chu kỳ dính sâu (giảm -50% giá, chậm 1.5x mọc). Xịt thuốc 100c bảo vệ <strong>24h</strong>. 2 quả sâu ủ thành +1 Phân hữu cơ.</li>
                    <li><strong>Độ phì đất</strong>: Khởi đầu 100%, giảm -5%/vụ; cải tạo lại 10c mỗi 5%.</li>
                  </ul>
                </div>

                <div className="border border-base-300 bg-base-100 p-2 space-y-1">
                  <div className="font-bold text-secondary">[2] ĐỘT BIẾN TỈ LỆ NGHỊCH &amp; GIÁ BÁN</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-base-content/85">
                    <li><strong>Quay 30s &amp; Cộng dồn 5x</strong>: Mỗi 30 giây sinh trưởng quay thêm tối đa 5 bản sao mỗi gen (VD: Kim Cương x9^5 = x59,049!).</li>
                    <li><strong>Quy luật Tỉ lệ nghịch</strong>: Tỉ lệ dính gen mới = <code>Base / (max(1, gen.mult) × max(1, cây.mult))</code> — gen càng đắt &amp; cây đã có nhiều tiền càng khó dính thêm.</li>
                    <li><strong>Cộng hưởng 3×3</strong>: [Bộ 3 thẳng hàng] -15% TG, +15% giá · [Kề Hoa] +25% giá &amp; +Thượng Hạng (x3) · [Đa Hệ 3+] +50% giá &amp; +Vàng (x5).</li>
                    <li><strong>Giá bán ròng (trừ 10% thuế)</strong>: <StealthText text="Giá gốc × Đột biến × Sao (1★=1x .. 5★=16x) × Tin chợ/Thời tiết × Prestige (+5%/cấp)." /></li>
                  </ul>
                </div>

                <div className="border border-base-300 bg-base-100 p-2 space-y-1">
                  <div className="font-bold text-success">[3] MÁY TẠO HẠT, NHÀ KÍNH &amp; VƯỜN ƯƠM</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-base-content/85">
                    <li><strong>Máy Tạo Hạt (Seed Maker)</strong>: Đưa 1 nông sản (ngắn ngày / giống lai) vào máy ở Tab 3 hoặc Tab 5 để ủ <strong>24h IRL</strong> (tối đa {SEED_MAKER_MAX_JOBS} khay song song) <StealthText text="→" /> thu <strong>+{SEED_MAKER_YIELD} hạt</strong> <em>giữ nguyên toàn bộ mutation</em> (kể cả lứa tái thu hoạch) &amp; làm sạch sâu.</li>
                    <li><strong>Nhà Kính (3 cấp: 27/54/81 ô)</strong>: Tự tưới 100%, chặn sâu bệnh &amp; đột biến xấu, luôn gắn <strong>+Thượng Hạng (H x3)</strong> khi thu hoạch.</li>
                    <li><strong>Vườn Ươm &amp; Ghép Gen</strong>: Lai 2–6 giống (50K × 3^(k-2)) tạo Siêu Lai/Thường/Cây Đểu; ghép 2 quả cùng loại tăng +1% tỷ lệ Siêu Lai (tối đa +20%).</li>
                  </ul>
                </div>

                <div className="border border-base-300 bg-base-100 p-2 space-y-1">
                  <div className="font-bold text-warning">[4] PRESTIGE x10 &amp; KINH TẾ LIÊN SERVER</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-base-content/85">
                    <li><strong>Thang giá Prestige <StealthText text="P1→P5" /></strong>: <strong><StealthText text="500M → 5B → 50B → 500B → 5T xu" /></strong> (bậc sau gấp 10x bậc trước).</li>
                    <li><strong>Thưởng Prestige</strong>: +5% giá bán toàn vườn mỗi cấp (P5 = +25%) và mở khóa nhóm hạt Thần thoại siêu giá trị trong Chợ.</li>
                    <li><strong>Công cụ hiếm (Xoay vòng 5p)</strong>: Máy tưới (AutoWater), Chiết hạt (Reclaimer), Xẻng dời cây, Khóa bảo vệ (Favorite).</li>
                    <li><strong>Leaderboard &amp; Chợ Hạt P2P</strong>: Mở <code>Leaderboard.tsx</code> để đua Top server, làm Nhiệm vụ ngày &amp; mua bán hạt giống giữa người chơi.</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="border border-base-300 p-2 bg-base-200/20">
                <div className="font-bold text-primary mb-1">
                  DANH SÁCH 31 GEN ĐỘT BIẾN ({state.discoveredEffects.length}/{EFFECTS.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                  {EFFECTS.map((eff) => {
                    const seen = state.discoveredEffects.includes(eff.id);
                    return (
                      <div
                        key={eff.id}
                        className={`border border-base-300/60 px-1.5 py-0.5 flex items-center justify-between ${
                          eff.multiplier < 1
                            ? 'text-error'
                            : eff.multiplier >= 5
                              ? 'text-secondary'
                              : 'text-base-content'
                        }`}
                      >
                        <span>
                          [{seen ? 'x' : ' '}] ({eff.mark}) {EFFECT_NAMES_VI[eff.id]}
                        </span>
                        <span className="font-bold">x{eff.multiplier}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border border-base-300 p-2 bg-base-200/20 space-y-2">
                <div className="font-bold text-info">DANH SÁCH {EVENTS.length} SỰ KIỆN THỜI TIẾT</div>
                <div className="max-h-72 overflow-y-auto space-y-1 text-[11px]">
                  {EVENTS.map((ev) => (
                    <div
                      key={ev.id}
                      className="border-b border-base-300/50 pb-0.5 flex flex-wrap justify-between gap-1"
                    >
                      <span className="font-bold">{EVENT_NAMES_VI[ev.id]}</span>
                      <span className="text-base-content/75">
                        TG:{ev.growScale}x | Bán:{ev.sellBonus}x | Gen:{' '}
                        {Object.entries(ev.effectChances)
                          .map(([k, v]) => `${EFFECT_NAMES_VI[k as keyof typeof EFFECT_NAMES_VI]} ${(Number(v) * 100).toFixed(0)}%`)
                          .join(', ') || '-'}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-base-300 pt-2">
                  <AsciiBtn
                    label="Reset toàn bộ Mutant Garden"
                    tone="error"
                    onClick={() => void dispatchAction({ kind: 'resetGarden' })}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
