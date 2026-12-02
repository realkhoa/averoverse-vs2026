/**
 * @file src/pages/FlowerBackyard.tsx
 * @brief Authoritative Flower Backyard & Apiary workspace synced with Garden.tsx and Restaurant.tsx (Bistro).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Droplets, Flower2, RefreshCw, ShoppingBag, Sparkles, UtensilsCrossed } from 'lucide-react';
import type { GardenActionPayload, GardenWorldInfo, GameSocketClientMessage, GameSocketServerEvent } from '../../shared/types';
import { UiIcon, UiProgressBar } from '../components/StealthPrimitives';
import { useStealthFormatter } from '../utils/stealthText';
import {
  applyGardenActionPure,
  CYCLE_DURATION_MS,
  createInitialGardenState,
  type GardenState,
} from '../garden/gardenEngine';
import {
  APIARY_PRODUCT_META,
  BEE_COLONY_PRICE,
  BEEHIVE_BUILD_PRICE,
  BISTRO_DECOR_CYCLES_PER_BUNDLE,
  computeFlowerNectarAura,
  FLOWERS,
  getFlowerBackyardOrchardBuff,
  MAX_BEEHIVES,
  MAX_FLOWER_PLOTS,
  nextBeehiveUpgradePrice,
  nextFlowerPlotPrice,
  normalizeFlowerBackyardState,
  type ApiaryProductId,
  type FlowerId,
} from '../garden/flowerBackyardEngine';
import {
  AUTH_CHANGED_EVENT,
  buildGameWebSocketUrl,
  fetchGameState,
  postGardenAction,
} from '../services/workerApi';

const GUEST_ID_KEY = 'averoverse_garden_guest_id';

/**
 * @brief Returns or creates the shared persistent guest ID matching Garden.tsx and Restaurant.tsx.
 * @return Guest identifier string.
 */
function getOrCreateGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_KEY);
    if (existing && existing.trim().length > 0) return existing;
    const generated = `guest-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(GUEST_ID_KEY, generated);
    return generated;
  } catch {
    return 'guest-local';
  }
}

/**
 * @brief Renders the Flower Backyard & Apiary workspace connected to Cloudflare Worker + D1.
 * @return FlowerBackyard JSX element.
 */
export function FlowerBackyard() {
  const fmtUi = useStealthFormatter();
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [state, setState] = useState<GardenState>(() => createInitialGardenState());
  const [world, setWorld] = useState<GardenWorldInfo | null>(null);
  const [activeFlowerId, setActiveFlowerId] = useState<FlowerId>('daisy');
  const [wsConnected, setWsConnected] = useState(false);
  const [authRevision, setAuthRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [statusLog, setStatusLog] = useState('Sẵn sàng chăm hoa và nuôi ong lấy mật!');
  const [statusOk, setStatusOk] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [syncedAtMs, setSyncedAtMs] = useState(() => Date.now());
  const wsRef = useRef<WebSocket | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const res = await fetchGameState(guestId);
      setState(res.state);
      setWorld(res.world);
      setSyncedAtMs(Date.now());
    } catch (err) {
      setStatusOk(false);
      setStatusLog(err instanceof Error ? err.message : 'Không tải được dữ liệu sân sau.');
    }
  }, [guestId]);

  useEffect(() => {
    const onAuthChanged = () => setAuthRevision((r) => r + 1);
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState, authRevision]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const socket = new WebSocket(buildGameWebSocketUrl(guestId));
    wsRef.current = socket;
    socket.onopen = () => setWsConnected(true);
    socket.onclose = () => setWsConnected(false);
    socket.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as GameSocketServerEvent;
        if (msg.type === 'welcome' || msg.type === 'state_sync') {
          setState(msg.state as GardenState);
          setWorld(msg.world);
          setSyncedAtMs(Date.now());
        } else if (msg.type === 'action_result') {
          setStatusOk(msg.ok);
          setStatusLog(msg.actionLog || msg.error || '');
        }
      } catch {
        // Ignore malformed socket frames
      }
    };
    return () => {
      socket.close();
      wsRef.current = null;
    };
  }, [guestId, authRevision]);

  const dispatchAction = useCallback(
    async (action: GardenActionPayload) => {
      const optimistic = applyGardenActionPure(state, action);
      if (optimistic.ok) {
        setState(optimistic.state);
        setStatusOk(true);
        setStatusLog(optimistic.actionLog);
      } else {
        setStatusOk(false);
        setStatusLog(optimistic.actionLog);
      }
      try {
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          const frame: GameSocketClientMessage = {
            type: 'garden_action',
            requestId: `fb-${Date.now().toString(36)}`,
            action,
          };
          ws.send(JSON.stringify(frame));
        } else {
          setBusy(true);
          const res = await postGardenAction(guestId, action);
          setState(res.state);
          setWorld(res.world);
          setSyncedAtMs(Date.now());
          setStatusOk(res.ok);
          setStatusLog(res.actionLog);
        }
      } catch (err) {
        setStatusOk(false);
        setStatusLog(err instanceof Error ? err.message : 'Thao tác thất bại.');
      } finally {
        setBusy(false);
      }
    },
    [guestId, state],
  );

  const fb = useMemo(() => normalizeFlowerBackyardState(state.flowerBackyard), [state.flowerBackyard]);
  const hasPerennialOrchard = useMemo(
    () => state.plots.some((p) => p.zone === 'perennial' && p.cropId !== null),
    [state.plots],
  );
  const nectarAura = useMemo(
    () => computeFlowerNectarAura(fb, hasPerennialOrchard),
    [fb, hasPerennialOrchard],
  );
  const orchardBuff = useMemo(() => getFlowerBackyardOrchardBuff(fb), [fb]);
  const nextCycleSec = useMemo(() => {
    if (!world) return 0;
    const elapsed = Math.max(0, nowMs - syncedAtMs);
    return Math.max(0, Math.ceil((world.remainingMs - elapsed) / 1000));
  }, [world, nowMs, syncedAtMs]);

  const flowerList = useMemo(() => Object.values(FLOWERS), []);
  const bistroDecorCycles = state.restaurant?.flowerDecorCyclesLeft ?? 0;
  const bistroDecorName = state.restaurant?.flowerDecorName ?? null;

  return (
    <div className="h-full w-full overflow-auto bg-base-100 text-base-content p-3 sm:p-4 text-xs">
      <div className="max-w-7xl mx-auto space-y-3">
        {/* Header Bar */}
        <div className="border border-base-300 bg-base-200/70 p-3 rounded-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UiIcon icon={Flower2} ascii="[FLW]" className="h-5 w-5 text-secondary" />
            <div>
              <div className="font-bold text-sm flex items-center gap-2">
                <span>Flower Backyard &amp; Apiary</span>
                <span className={`badge badge-xs ${wsConnected ? 'badge-success' : 'badge-warning'}`}>
                  {wsConnected ? 'WS Live' : 'HTTP'}
                </span>
              </div>
              <div className="text-[11px] opacity-75">
                {fmtUi('Trồng hoa · Nuôi ong lấy mật · Thụ phấn Vườn Cây Ăn Quả & Cắm hoa/Nguyên liệu Bistro')}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="badge badge-sm badge-outline font-mono">
              Ví: <span className="font-bold text-success ml-1">{state.balanceVnd.toLocaleString()}đ</span>
            </div>
            <div className="badge badge-sm badge-outline font-mono">
              <UiIcon icon={Droplets} ascii="[H2O]" className="h-3 w-3 mr-1 text-info" />
              Nước: {state.waterLevel}/{state.maxWater}
            </div>
            <div className="badge badge-sm badge-outline font-mono">
              Cycle #{world?.cycle ?? state.cycle} ({Math.floor(nextCycleSec / 60)}m{String(nextCycleSec % 60).padStart(2, '0')}s)
            </div>
            <button
              type="button"
              onClick={() => void refreshState()}
              className="btn btn-xs btn-ghost gap-1"
              disabled={busy}
            >
              <UiIcon icon={RefreshCw} ascii="[~]" className="h-3 w-3" /> Đồng bộ
            </button>
          </div>
        </div>

        {/* Status Bar + Synergies */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
          <div
            className={`border px-3 py-2 rounded-sm flex items-center gap-2 ${
              statusOk
                ? 'border-success/40 bg-success/10 text-success'
                : 'border-error/40 bg-error/10 text-error'
            }`}
          >
            <UiIcon icon={Sparkles} ascii="[!]" className="h-4 w-4 shrink-0" />
            <span className="font-medium">{fmtUi(statusLog)}</span>
          </div>

          <div className="border border-primary/30 bg-primary/5 px-3 py-2 rounded-sm flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-primary">Thụ Phấn Cây Ăn Quả</div>
              <div className="text-[11px] opacity-80">
                {orchardBuff.activeColonies} đàn ong · Sản lượng quả{' '}
                <strong className="text-success">x{orchardBuff.yieldMultiplier.toFixed(2)}</strong> ·{' '}
                {hasPerennialOrchard ? 'Có hoa vườn quả (+40 mật)' : 'Chưa trồng cây lâu năm'}
              </div>
            </div>
          </div>

          <div className="border border-secondary/30 bg-secondary/5 px-3 py-2 rounded-sm flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-secondary flex items-center gap-1">
                <UiIcon icon={UtensilsCrossed} ascii="[BST]" className="h-3.5 w-3.5" /> Bình Hoa Tươi Bistro &amp; Nhân Viên
              </div>
              <div className="text-[11px] opacity-80">
                {fmtUi(
                  bistroDecorCycles > 0
                    ? `${bistroDecorName ?? 'Hoa tươi'} · còn ${bistroDecorCycles}c`
                    : 'Chưa cắm hoa',
                )}{' '}
                | NV:{' '}
                {state.farmWorker?.hired
                  ? `Đang làm (${state.farmWorker.tasks.plant ? 'Tự trồng hoa & chăm ong' : 'Chỉ tưới/thu hoa & thu mật'})`
                  : 'Chưa thuê (thuê ở Garden.tsx)'}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
          {/* Left 8 cols: Flower Plots + Apiary Beehives */}
          <div className="xl:col-span-8 space-y-3">
            {/* Flower Beds */}
            <div className="border border-base-300 bg-base-200/30 p-3 rounded-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">
                  Luống Hoa Sân Sau ({fb.unlockedPlots}/{MAX_FLOWER_PLOTS}) · Mật hoa hiện tại:{' '}
                  <span className="text-warning">{nectarAura}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void dispatchAction({ type: 'flower_water_all' })}
                    className="btn btn-xs btn-info"
                  >
                    Tưới hết
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void dispatchAction({ type: 'flower_harvest_all' })}
                    className="btn btn-xs btn-success"
                  >
                    Thu hết
                  </button>
                  {fb.unlockedPlots < MAX_FLOWER_PLOTS && (
                    <button
                      type="button"
                      disabled={busy || state.balanceVnd < nextFlowerPlotPrice(fb.unlockedPlots)}
                      onClick={() => void dispatchAction({ type: 'flower_expand_plot' })}
                      className="btn btn-xs btn-warning"
                    >
                      +Mở luống ({nextFlowerPlotPrice(fb.unlockedPlots).toLocaleString()}đ)
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {fb.plots.map((plot) => {
                  const spec = plot.flowerId ? FLOWERS[plot.flowerId] : null;
                  const ready = Boolean(spec && !plot.dead && plot.stage >= spec.growCycles);
                  const pct = spec ? Math.min(100, Math.round((plot.stage / spec.growCycles) * 100)) : 0;
                  return (
                    <div
                      key={plot.id}
                      className={`border p-2 rounded-sm bg-base-100 space-y-1.5 ${
                        plot.dead
                          ? 'border-error/60 bg-error/5'
                          : ready
                            ? 'border-success/70 bg-success/5'
                            : 'border-base-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold">Luống #{plot.index}</span>
                        {spec && (
                          <span className="text-base" title={spec.name}>
                            {spec.emoji}
                          </span>
                        )}
                      </div>

                      {!spec ? (
                        <div className="space-y-1.5">
                          <div className="text-[11px] opacity-60">Đất trống</div>
                          <button
                            type="button"
                            disabled={busy || (fb.seedPackets[activeFlowerId] ?? 0) < 1}
                            onClick={() =>
                              void dispatchAction({
                                type: 'flower_plant',
                                plotId: plot.id,
                                flowerId: activeFlowerId,
                              })
                            }
                            className="btn btn-xs btn-primary w-full"
                          >
                            Gieo {FLOWERS[activeFlowerId].name}
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="font-semibold text-[11px]">{spec.name}</div>
                          <UiProgressBar
                            tone={ready ? 'success' : 'secondary'}
                            className="w-full h-1.5"
                            value={pct}
                            max={100}
                            width={14}
                          />
                          <div className="flex items-center justify-between text-[10px] opacity-75">
                            <span>
                              {plot.dead
                                ? 'Héo khô'
                                : ready
                                  ? 'Nở rộ!'
                                  : `${plot.stage}/${spec.growCycles} cycle`}
                            </span>
                            <span>{fmtUi(plot.watered ? '💧 Đã tưới' : `Khô ${plot.dryCycles}/3`)}</span>
                          </div>
                          <div className="flex gap-1 pt-0.5">
                            {!plot.dead && !plot.watered && !ready && (
                              <button
                                type="button"
                                disabled={busy || state.waterLevel < 1}
                                onClick={() => void dispatchAction({ type: 'flower_water', plotId: plot.id })}
                                className="btn btn-xs btn-info flex-1"
                              >
                                Tưới
                              </button>
                            )}
                            {(ready || plot.dead) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void dispatchAction({ type: 'flower_harvest', plotId: plot.id })}
                                className={`btn btn-xs flex-1 ${plot.dead ? 'btn-error' : 'btn-success'}`}
                              >
                                {plot.dead ? 'Dọn' : 'Thu'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Apiary (Beekeeping) */}
            <div className="border border-base-300 bg-base-200/30 p-3 rounded-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">
                  Trại Ong Mật ({fb.hives.length}/{MAX_BEEHIVES} thùng)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void dispatchAction({ type: 'flower_collect_all_hives' })}
                    className="btn btn-xs btn-success"
                  >
                    Thu hết mật
                  </button>
                  {fb.hives.length < MAX_BEEHIVES && (
                    <button
                      type="button"
                      disabled={busy || state.balanceVnd < BEEHIVE_BUILD_PRICE}
                      onClick={() => void dispatchAction({ type: 'flower_build_hive' })}
                      className="btn btn-xs btn-warning"
                    >
                      +Dựng thùng ong ({BEEHIVE_BUILD_PRICE.toLocaleString()}đ)
                    </button>
                  )}
                </div>
              </div>

              {fb.hives.length === 0 ? (
                <div className="border border-dashed border-base-300 bg-base-100 p-3 text-center opacity-70">
                  Chưa có thùng ong nào. Dựng thùng ong để thu Mật rừng, Mật hoa quả, Sữa ong chúa và buff cây ăn quả!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {fb.hives.map((hive) => {
                    const storedTotal =
                      hive.rawHoneyStored +
                      hive.fruitHoneyStored +
                      hive.beeswaxStored +
                      hive.royalJellyStored;
                    return (
                      <div key={hive.id} className="border border-base-300 bg-base-100 p-2.5 rounded-sm space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold">{fmtUi(`🐝 Thùng #${hive.index}`)}</span>
                          <span className="badge badge-xs badge-warning">Lv.{hive.level}</span>
                        </div>
                        {!hive.hasColony ? (
                          <button
                            type="button"
                            disabled={busy || state.balanceVnd < BEE_COLONY_PRICE}
                            onClick={() =>
                              void dispatchAction({ type: 'flower_stock_bees', hiveId: hive.id })
                            }
                            className="btn btn-xs btn-primary w-full"
                          >
                            Thả Ong Chúa ({BEE_COLONY_PRICE.toLocaleString()}đ)
                          </button>
                        ) : (
                          <>
                            <div className="text-[11px] space-y-0.5 font-mono">
                              <div>Mật rừng: {hive.rawHoneyStored} · Hoa quả: {hive.fruitHoneyStored}</div>
                              <div>Sáp ong: {hive.beeswaxStored} · Sữa ong chúa: {hive.royalJellyStored}</div>
                            </div>
                            <div className="flex gap-1 pt-1">
                              <button
                                type="button"
                                disabled={busy || storedTotal < 1}
                                onClick={() =>
                                  void dispatchAction({ type: 'flower_collect_hive', hiveId: hive.id })
                                }
                                className="btn btn-xs btn-success flex-1"
                              >
                                Thu mật
                              </button>
                              {hive.level < 3 && (
                                <button
                                  type="button"
                                  disabled={busy || state.balanceVnd < nextBeehiveUpgradePrice(hive.level)}
                                  onClick={() =>
                                    void dispatchAction({ type: 'flower_upgrade_hive', hiveId: hive.id })
                                  }
                                  className="btn btn-xs btn-warning"
                                >
                                  Up ({(nextBeehiveUpgradePrice(hive.level) / 1e6).toFixed(1)}M)
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 cols: Seed Shop + Harvested Flowers / Honey Bag & Bistro Bridge */}
          <div className="xl:col-span-4 space-y-3">
            {/* Flower Seed Shop */}
            <div className="border border-base-300 bg-base-200/30 p-3 rounded-sm space-y-2">
              <div className="font-bold text-sm flex items-center gap-1.5">
                <ShoppingBag className="h-4 w-4 text-primary" /> Cửa Hàng Hạt Hoa
              </div>
              <div className="space-y-1.5">
                {flowerList.map((spec) => {
                  const ownedSeeds = fb.seedPackets[spec.id] ?? 0;
                  const isSelected = activeFlowerId === spec.id;
                  return (
                    <div
                      key={spec.id}
                      className={`border p-2 rounded-sm bg-base-100 flex items-center justify-between gap-2 ${
                        isSelected ? 'border-primary' : 'border-base-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveFlowerId(spec.id)}
                        className="text-left flex-1"
                      >
                        <div className="font-semibold">
                          {fmtUi(`${spec.emoji} ${spec.name}`)}{' '}
                          <span className="text-[10px] opacity-70">({ownedSeeds} hạt)</span>
                        </div>
                        <div className="text-[10px] opacity-70">
                          {fmtUi(`${spec.growCycles} cycle · +${spec.nectarPerCycle} mật · ${spec.packetPriceVnd.toLocaleString()}đ/${spec.packetSize} hạt`)}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={busy || state.balanceVnd < spec.packetPriceVnd}
                        onClick={() =>
                          void dispatchAction({ type: 'flower_buy_seed', flowerId: spec.id, qty: 1 })
                        }
                        className="btn btn-xs btn-primary"
                      >
                        Mua
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Warehouse & Bistro Export */}
            <div className="border border-base-300 bg-base-200/30 p-3 rounded-sm space-y-2">
              <div className="font-bold text-sm">Kho Hoa &amp; Mật Ong</div>

              <div className="space-y-1">
                {flowerList.map((spec) => {
                  const qty = fb.flowerBundles[spec.id] ?? 0;
                  if (qty <= 0) return null;
                  return (
                    <div
                      key={`bag-fl-${spec.id}`}
                      className="border border-base-300 bg-base-100 px-2 py-1.5 rounded-sm flex items-center justify-between gap-2"
                    >
                      <span>
                        {fmtUi(`${spec.emoji} ${spec.name}`)} <strong>x{qty}</strong>
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void dispatchAction({ type: 'flower_send_decor_bistro', flowerId: spec.id })
                        }
                        className="btn btn-xs btn-secondary"
                        title={`Cắm bàn Bistro +${BISTRO_DECOR_CYCLES_PER_BUNDLE} cycle`}
                      >
                        Cắm Bistro
                      </button>
                    </div>
                  );
                })}

                {(Object.keys(APIARY_PRODUCT_META) as ApiaryProductId[]).map((pId) => {
                  const qty = fb.apiaryProducts[pId] ?? 0;
                  if (qty <= 0) return null;
                  const meta = APIARY_PRODUCT_META[pId];
                  return (
                    <div
                      key={`bag-ap-${pId}`}
                      className="border border-base-300 bg-base-100 px-2 py-1.5 rounded-sm flex items-center justify-between gap-2"
                    >
                      <span>
                        {fmtUi(`🍯 ${meta.name}`)} <strong>x{qty} {meta.unitLabel}</strong>
                      </span>
                      <span className="text-[10px] opacity-70">{meta.unitPriceVnd.toLocaleString()}đ</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void dispatchAction({ type: 'flower_transfer_to_bistro' })}
                  className="btn btn-xs btn-secondary w-full"
                >
                  Chuyển Hoa Nhài / Phong Lan / Mật sang Tủ lạnh Bistro
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void dispatchAction({ type: 'flower_sell_all' })}
                  className="btn btn-xs btn-success w-full"
                >
                  Bán hết Hoa &amp; Mật tại chỗ
                </button>
              </div>
              <div className="text-[10px] opacity-65">
                Chu kỳ server mỗi {Math.round(CYCLE_DURATION_MS / 60_000)} phút. Buff thụ phấn tự cộng vào Cây ăn quả ở Garden.tsx.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
